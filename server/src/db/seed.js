import { pathToFileURL } from 'node:url';
import { openDb, getDb, closeDb, nowIso, todayIso, tx, ensureSchema } from './database.js';
import { hashPassword } from '../core/password.js';
import { insertStockMovement } from '../services/masterService.js';

async function hasTableRows(table) {
  return (await getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).n > 0;
}

async function insertDefault(table, rows) {
  const db = getDb();
  if (await hasTableRows(table)) return;
  const now = nowIso();
  for (const row of rows) {
    const keys = Object.keys(row);
    await db.prepare(
      `INSERT INTO ${table} (${keys.join(', ')}, created_at) VALUES (${keys.map(() => '?').join(', ')}, ?)`,
    ).run(...keys.map((k) => row[k]), now);
  }
}

export async function seed({ demo = false } = {}) {
  const db = openDb();
  const now = nowIso();

  await ensureSchema();

  const userCount = (await db.prepare('SELECT COUNT(*) AS n FROM users').get()).n;
  if (!userCount) {
    await db.prepare(
      `INSERT INTO users (username, full_name, password_hash, role, active, created_at, updated_at)
       VALUES (?, ?, ?, 'admin', 1, ?, ?)`,
    ).run('admin', 'Administrator', hashPassword('Ledger#2026!Secure'), now, now);
  }

  await db.prepare(
    `INSERT INTO company_profile (id, name, country, currency, locale, date_format, qty_precision, money_precision, updated_at)
     VALUES (1, 'Ledger Book', 'Pakistan', 'PKR', 'en-PK', 'dd/MM/yyyy', 3, 2, ?)
     ON CONFLICT(id) DO NOTHING`,
  ).run(now);

  await insertDefault('customer_groups', [
    { title: 'General', active: 1 },
    { title: 'Retail', active: 1 },
    { title: 'Wholesale', active: 1 },
  ]);
  await insertDefault('supplier_groups', [
    { title: 'General', active: 1 },
    { title: 'Local', active: 1 },
    { title: 'Import', active: 1 },
  ]);

  if (!(await hasTableRows('locations'))) {
    const country = Number(
      (await db
        .prepare("INSERT INTO locations (kind, title, active, created_at) VALUES ('country', 'Pakistan', 1, ?) RETURNING id")
        .get(now)).id,
    );
    for (const city of ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta']) {
      await db.prepare('INSERT INTO locations (kind, title, parent_id, active, created_at) VALUES (?, ?, ?, 1, ?)').run(
        'city',
        city,
        country,
        now,
      );
    }
    for (const sector of ['Commercial', 'Industrial', 'Residential']) {
      await db.prepare('INSERT INTO locations (kind, title, active, created_at) VALUES (?, ?, 1, ?)').run(
        'sector',
        sector,
        now,
      );
    }
  }

  await insertDefault('categories', [
    { title: 'General', code: 'GEN', active: 1 },
    { title: 'Electronics', code: 'ELEC', active: 1 },
    { title: 'Grocery', code: 'GROC', active: 1 },
  ]);
  await insertDefault('measures', [
    { title: 'Pieces', abbreviation: 'pcs', active: 1 },
    { title: 'Box', abbreviation: 'box', active: 1 },
    { title: 'Kilogram', abbreviation: 'kg', active: 1 },
    { title: 'Litre', abbreviation: 'ltr', active: 1 },
  ]);
  await insertDefault('brands', [{ title: 'Generic', active: 1 }]);

  if (!(await hasTableRows('banks'))) {
    await db.prepare(
      'INSERT INTO banks (name, type, charges_rate, description, active, created_at) VALUES (?, ?, 0, ?, 1, ?)',
    ).run('Meezan Bank', 'Non Merchant', 'Default bank master', now);
    await db.prepare(
      'INSERT INTO banks (name, type, charges_rate, description, active, created_at) VALUES (?, ?, 0, ?, 1, ?)',
    ).run('Habib Bank Limited', 'Merchant', 'Merchant account', now);
  }

  if (!(await hasTableRows('accounts'))) {
    const accounts = [
      ['1000', 'Cash', 'Asset', 0, 0],
      ['1100', 'Accounts Receivable', 'Asset', 0, 0],
      ['2000', 'Accounts Payable', 'Liability', 0, 0],
      ['3000', "Owner's Equity", 'Equity', 0, 0],
      ['3200', 'Shareholder Capital', 'Shareholder', 0, 1],
      ['4000', 'Sales', 'Income', 0, 0],
      ['5000', 'Rent Expense', 'Expense', 1, 0],
      ['5100', 'Utilities Expense', 'Expense', 1, 0],
    ];
    for (const [code, title, classification, isExpense, isShareholder] of accounts) {
      await db.prepare(
        `INSERT INTO accounts (code, title, classification, is_expense, is_shareholder, opening_balance, active, created_at)
         VALUES (?, ?, ?, ?, ?, 0, 1, ?)`,
      ).run(code, title, classification, isExpense, isShareholder, now);
    }
  }

  if (!(await hasTableRows('shortcut_links'))) {
    const shortcuts = [
      ['Customers', '/customers', 10],
      ['Items', '/items', 20],
      ['Demand list', '/reports/demand', 30],
      ['Stock audit', '/stock-audits', 40],
    ];
    for (const [label, route, sort] of shortcuts) {
      await db.prepare(
        'INSERT INTO shortcut_links (label, route, sort_order, active, created_at) VALUES (?, ?, ?, 1, ?)',
      ).run(label, route, sort, now);
    }
  }

  if (demo) await seedDemo(now);
  return { users: (await db.prepare('SELECT COUNT(*) AS n FROM users').get()).n };
}

async function seedDemo(now) {
  const db = getDb();
  if (await hasTableRows('customers')) return;
  const admin = await db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get();
  const groups = await db.prepare('SELECT id, title FROM customer_groups').all();
  const cities = await db.prepare("SELECT id, title FROM locations WHERE kind = 'city'").all();
  const category = await db.prepare("SELECT id FROM categories WHERE title = 'General'").get();
  const measure = await db.prepare("SELECT id FROM measures WHERE title = 'Pieces'").get();
  const brand = await db.prepare("SELECT id FROM brands WHERE title = 'Generic'").get();
  const city = cities[0]?.id || null;
  const group = groups[0]?.id || null;

  await tx(async () => {
    const customers = [
      ['Ahmed Traders', 'Ahmed', 'Khan', '03001234567', 'ahmed@example.com', 'C-1001'],
      ['Fatima Store', 'Fatima', 'Bibi', '03219876543', 'fatima@example.com', 'C-1002'],
      ['Bilal Enterprises', 'Bilal', 'Ahmed', '03331112223', 'bilal@example.com', 'C-1003'],
    ];
    for (const [accountTitle, first, last, mobile, email, code] of customers) {
      await db.prepare(
        `INSERT INTO customers
          (registration_date, customer_group_id, account_title, manual_code, first_name, last_name, mobile, email, city_id, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(todayIso(), group, accountTitle, code, first, last, mobile, email, city, now, now);
    }

    const suppliers = [
      ['Metro Wholesale', 'Usman', 'Ali', '03451234567', 'metro@example.com', 'Meezan Bank', 'PK36MEZN0001'],
      ['Global Imports', 'Sara', 'Iqbal', '03007778889', 'global@example.com', 'Meezan Bank', 'PK36MEZN0002'],
    ];
    for (const [accountTitle, first, last, mobile, email, bankName, account] of suppliers) {
      await db.prepare(
        `INSERT INTO suppliers
          (supplier_group_id, account_title, mobile, first_name, last_name, email, bank_name, bank_title, bank_account_number, city_id, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(group, accountTitle, mobile, first, last, email, bankName, first, account, city, now, now);
    }

    await db
      .prepare(
        `INSERT INTO employees
          (registration_date, employee_code, account_title, designation, salary_type, salary_amount, commission_amount, first_name, last_name, email, mobile, city_id, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(todayIso(), 'EMP-001', 'Hassan Raza', 'Sales Officer', 'Monthly', 8500000, 'Hassan', 'Raza', 'hassan@example.com', '03001110000', city, now, now);

    const items = [
      ['Rice Basmati 5kg', 'ITM-001', 120000, 145000, 15000, 20],
      ['Cooking Oil 1L', 'ITM-002', 45000, 52000, 10000, 30],
      ['LED Bulb 12W', 'ITM-003', 30000, 42000, 5000, 15],
      ['Tea Pack 500g', 'ITM-004', 70000, 88000, 8000, 25],
      ['Notebook A4', 'ITM-005', 12000, 18000, 3000, 50],
    ];
    let index = 0;
    for (const [title, code, purchase, sale, minSale, minQty] of items) {
      const inserted = await db
        .prepare(
          `INSERT INTO items
            (category_id, manual_code, title, measure_id, brand_id, stock_qty, purchase_price, sale_price,
             sale_discount, min_sale_price, min_qty, scan_type, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?, 'General', 1, ?, ?) RETURNING id`,
        )
        .get(category?.id, code, title, measure?.id, brand?.id, purchase, sale, minSale, minQty * 1000, now, now);
      const id = Number(inserted.id);
      await db.prepare('UPDATE items SET barcode = ? WHERE id = ?').run(`LB${String(id).padStart(10, '0')}`, id);
      const openingQty = (index % 3 === 0 ? 5 : 40) * 1000;
      await insertStockMovement({
        itemId: id,
        qtyChange: openingQty,
        source: 'opening',
        reason: 'Demo opening stock',
        userId: admin?.id ?? null,
        at: now,
      });
      index += 1;
    }
  });
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  const demo = process.argv.includes('--demo');
  seed({ demo })
    .then(async () => {
      console.log('Seed complete.');
      if (demo) console.log('Demo master data inserted.');
      console.log('Default administrator: admin / Ledger#2026!Secure (change immediately).');
      await closeDb();
    })
    .catch(async (error) => {
      console.error('Seed failed:', error);
      await closeDb();
      process.exit(1);
    });
}
