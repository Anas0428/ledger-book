import { getDb } from '../db/database.js';
import { fromMinor } from '../core/money.js';

export async function dashboardData(user) {
  const db = getDb();
  const [company, stats, recent_events, shortcuts, recent_customers] = await Promise.all([
    db.prepare('SELECT * FROM company_profile WHERE id = 1').get(),
    db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM customers WHERE active = 1) AS customers,
           (SELECT COUNT(*) FROM suppliers WHERE active = 1) AS suppliers,
           (SELECT COUNT(*) FROM employees WHERE active = 1) AS employees,
           (SELECT COUNT(*) FROM items WHERE active = 1) AS items,
           (SELECT COUNT(*) FROM banks WHERE active = 1) AS banks,
           (SELECT COUNT(*) FROM categories WHERE active = 1) AS categories,
           (SELECT COUNT(*) FROM items WHERE active = 1 AND min_qty > 0 AND stock_qty <= min_qty) AS low_stock,
           (SELECT COUNT(*) FROM stock_audits WHERE status = 'draft') AS stock_audits_draft,
           (SELECT COUNT(*) FROM users WHERE active = 1) AS users,
           (SELECT COALESCE(SUM(stock_qty * purchase_price), 0) FROM items WHERE active = 1) AS inventory`,
      )
      .get(),
    db
      .prepare(
        `SELECT id, actor_name, at, entity, record_id, action, reason
         FROM audit_events ORDER BY at DESC, id DESC LIMIT 10`,
      )
      .all(),
    db
      .prepare('SELECT id, label, route FROM shortcut_links WHERE active = 1 ORDER BY sort_order, label')
      .all(),
    db
      .prepare(
        `SELECT id, first_name, last_name, account_title, manual_code, created_at
         FROM customers WHERE active = 1 ORDER BY id DESC LIMIT 5`,
      )
      .all(),
  ]);

  const inventory = stats.inventory;
  const counts = {
    customers: stats.customers,
    suppliers: stats.suppliers,
    employees: stats.employees,
    items: stats.items,
    banks: stats.banks,
    categories: stats.categories,
    low_stock: stats.low_stock,
    stock_audits_draft: stats.stock_audits_draft,
    users: stats.users,
  };
  const recentCustomers = recent_customers.map((c) => ({
    ...c,
    display_name: c.account_title || `${c.first_name} ${c.last_name || ''}`.trim(),
  }));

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
    recent_customers: recentCustomers,
    greeting_name: user.full_name,
  };
}
