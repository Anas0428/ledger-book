import { getDb } from '../db/database.js';
import { fromMinor } from '../core/money.js';

export async function dashboardData(user) {
  const db = getDb();
  const count = async (sql, ...args) => (await db.prepare(sql).get(...args)).n;
  const company = await db.prepare('SELECT * FROM company_profile WHERE id = 1').get();
  const inventory = (await db
    .prepare('SELECT COALESCE(SUM(stock_qty * purchase_price), 0) AS v FROM items WHERE active = 1')
    .get()).v;

  const counts = {
    customers: await count('SELECT COUNT(*) AS n FROM customers WHERE active = 1'),
    suppliers: await count('SELECT COUNT(*) AS n FROM suppliers WHERE active = 1'),
    employees: await count('SELECT COUNT(*) AS n FROM employees WHERE active = 1'),
    items: await count('SELECT COUNT(*) AS n FROM items WHERE active = 1'),
    banks: await count('SELECT COUNT(*) AS n FROM banks WHERE active = 1'),
    categories: await count('SELECT COUNT(*) AS n FROM categories WHERE active = 1'),
    low_stock: await count(
      'SELECT COUNT(*) AS n FROM items WHERE active = 1 AND min_qty > 0 AND stock_qty <= min_qty',
    ),
    stock_audits_draft: await count("SELECT COUNT(*) AS n FROM stock_audits WHERE status = 'draft'"),
    users: await count('SELECT COUNT(*) AS n FROM users WHERE active = 1'),
  };

  const recent_events = await db
    .prepare(
      `SELECT id, actor_name, at, entity, record_id, action, reason
       FROM audit_events ORDER BY at DESC, id DESC LIMIT 10`,
    )
    .all();

  const shortcuts = await db
    .prepare('SELECT id, label, route FROM shortcut_links WHERE active = 1 ORDER BY sort_order, label')
    .all();

  const recent_customers = (await db
    .prepare(
      `SELECT id, first_name, last_name, account_title, manual_code, created_at
       FROM customers WHERE active = 1 ORDER BY id DESC LIMIT 5`,
    )
    .all())
    .map((c) => ({ ...c, display_name: c.account_title || `${c.first_name} ${c.last_name || ''}`.trim() }));

  return {
    company: company
      ? {
          name: company.name,
          currency: company.currency,
          locale: company.locale,
          logo_path: company.logo_path,
        }
      : null,
    counts,
    inventory_value: fromMinor(Math.round(Number(inventory) / 1000), 'money'),
    recent_events,
    shortcuts,
    recent_customers,
    greeting_name: user.full_name,
  };
}
