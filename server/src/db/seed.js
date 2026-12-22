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
     VALUES (1, 'GTEX', 'Pakistan', 'PKR', 'en-PK', 'dd/MM/yyyy', 3, 2, ?)
     ON CONFLICT(id) DO NOTHING`,
  ).run(now);
  // Rename the legacy default company profile once the application is rebranded.
  await db
    .prepare(
      `UPDATE company_profile
       SET name = 'GTEX', updated_at = ?
       WHERE id = 1 AND lower(trim(name)) = 'ledger book'`,
    )
    .run(now);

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

  const locationKinds = new Set(
    (await db.prepare('SELECT DISTINCT kind FROM locations').all()).map((row) => row.kind),
  );
  if (!locationKinds.has('country')) {
    await db
      .prepare("INSERT INTO locations (kind, title, active, created_at) VALUES ('country', 'Pakistan', 1, ?)")
      .run(now);
  }
  if (!locationKinds.has('sector')) {
    for (const sector of ['Commercial', 'Industrial', 'Residential']) {
      await db.prepare('INSERT INTO locations (kind, title, active, created_at) VALUES (?, ?, 1, ?)').run(
        'sector',
        sector,
        now,
      );
    }
  }
  const country = await db
    .prepare("SELECT id FROM locations WHERE kind = 'country' AND lower(trim(title)) = 'pakistan' LIMIT 1")
    .get();
  if (country?.id) {
    await db.prepare("UPDATE locations SET parent_id = ? WHERE kind = 'city' AND parent_id IS NULL").run(country.id);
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

  const defaultAccounts = [
    ['1000', 'Cash', 'Asset', 0, 0, null],
    ['1100', 'Accounts Receivable', 'Asset', 0, 0, null],
    ['1200', 'Inventory', 'Asset', 0, 0, null],
    ['1210', 'Inventory - Warehouse', 'Asset', 0, 0, '1200'],
    ['1300', 'Prepaid Expenses', 'Asset', 0, 0, null],
    ['1500', 'Fixed Assets', 'Asset', 0, 0, null],
    ['2000', 'Accounts Payable', 'Liability', 0, 0, null],
    ['2100', 'Accrued Liabilities', 'Liability', 0, 0, null],
    ['2200', 'Bank Overdraft', 'Liability', 0, 0, null],
    ['2300', 'Long-term Loans', 'Liability', 0, 0, null],
    ['2400', 'Mortgage Loans', 'Liability', 0, 0, null],
    ['2500', 'Debentures', 'Liability', 0, 0, null],
    ['3000', "Owner's Equity", 'Equity', 0, 0, null],
    ['3100', 'Retained Earnings', 'Equity', 0, 0, null],
    ['3200', 'Shareholder Capital', 'Shareholder', 0, 1, null],
    ['4000', 'Sales', 'Income', 0, 0, null],
    ['4100', 'Service Income', 'Income', 0, 0, null],
    ['4200', 'Other Income', 'Income', 0, 0, null],
    ['5000', 'Rent Expense', 'Expense', 1, 0, null],
    ['5100', 'Utilities Expense', 'Expense', 1, 0, null],
    ['5200', 'Salaries & Wages', 'Expense', 1, 0, null],
    ['5210', 'Salaries - Administration', 'Expense', 1, 0, '5200'],
    ['5300', 'Transport & Fuel', 'Expense', 1, 0, null],
    ['5400', 'Marketing & Advertising', 'Expense', 1, 0, null],
    ['5500', 'Office Supplies', 'Expense', 1, 0, null],
    ['5600', 'Repairs & Maintenance', 'Expense', 1, 0, null],
    ['5700', 'Professional Fees', 'Expense', 1, 0, null],
    ['5800', 'Bank Charges', 'Expense', 1, 0, null],
    ['5900', 'Miscellaneous Expense', 'Expense', 1, 0, null],
  ];
  const existingAccounts = await db.prepare('SELECT id, code, parent_id FROM accounts').all();
  const accountByCode = new Map(
    existingAccounts
      .filter((a) => a.code)
      .map((a) => [String(a.code).trim().toUpperCase(), a]),
  );
  for (const [code, title, classification, isExpense, isShareholder, parentCode] of defaultAccounts) {
    if (accountByCode.has(code)) continue;
    const inserted = await db
      .prepare(
        `INSERT INTO accounts (code, title, classification, is_expense, is_shareholder, opening_balance, active, created_at)
         VALUES (?, ?, ?, ?, ?, 0, 1, ?) RETURNING id`,
      )
      .get(code, title, classification, isExpense, isShareholder, now);
    accountByCode.set(code, { id: Number(inserted.id), code, parent_id: null });
  }
  for (const [code, , , , , parentCode] of defaultAccounts) {
    if (!parentCode) continue;
    const row = accountByCode.get(code);
    const parent = accountByCode.get(parentCode);
    if (row?.id && parent?.id) {
      const current = await db.prepare('SELECT parent_id FROM accounts WHERE id = ?').get(row.id);
      if (current && current.parent_id === null) {
        await db.prepare('UPDATE accounts SET parent_id = ? WHERE id = ?').run(parent.id, row.id);
      }
    }
  }

  if (!(await hasTableRows('expense_account_mappings'))) {
    const mappings = [
      ['Rent', '5000'],
      ['Utilities', '5100'],
      ['Salaries & Wages', '5200'],
      ['Transport & Fuel', '5300'],
      ['Office Supplies', '5500'],
    ];
    for (const [expenseType, code] of mappings) {
      const account = accountByCode.get(code);
      if (!account) continue;
      await db
        .prepare(
          `INSERT INTO expense_account_mappings (expense_type, account_id, active, created_at)
           VALUES (?, ?, 1, ?)`,
        )
        .run(expenseType, account.id, now);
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
