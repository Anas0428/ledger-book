-- GTEX - local-first business management system
-- Logical data model per SRS sections 3 and 5. Money is stored as integer
-- minor units (paisa), quantities as integer thousandths, percentages as
-- basis points (1/100 of a percent). Binary floating point is never used for
-- persisted financial values.

PRAGMA user_version = 1;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL COLLATE NOCASE UNIQUE,
  full_name     TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'operator'
                CHECK (role IN ('admin', 'manager', 'operator', 'stock')),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  created_by    INTEGER,
  updated_by    INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash   TEXT NOT NULL UNIQUE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT,
  updated_at TEXT,
  updated_by INTEGER
);

CREATE TABLE IF NOT EXISTS company_profile (
  id              INTEGER PRIMARY KEY CHECK (id = 1),
  name            TEXT NOT NULL DEFAULT '',
  legal_name      TEXT,
  ntn             TEXT,
  cnic            TEXT,
  phone           TEXT,
  email           TEXT,
  website         TEXT,
  address         TEXT,
  city            TEXT,
  country         TEXT DEFAULT 'Pakistan',
  logo_path       TEXT,
  currency        TEXT NOT NULL DEFAULT 'PKR',
  locale          TEXT NOT NULL DEFAULT 'en-PK',
  date_format     TEXT NOT NULL DEFAULT 'dd/MM/yyyy',
  qty_precision   INTEGER NOT NULL DEFAULT 3,
  money_precision INTEGER NOT NULL DEFAULT 2,
  updated_at      TEXT,
  updated_by      INTEGER
);

CREATE TABLE IF NOT EXISTS customer_groups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL COLLATE NOCASE UNIQUE,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS supplier_groups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL COLLATE NOCASE UNIQUE,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- Reusable location values. kind = sector | area | zone | city | country.
CREATE TABLE IF NOT EXISTS locations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL CHECK (kind IN ('sector', 'area', 'zone', 'city', 'country')),
  title      TEXT NOT NULL COLLATE NOCASE,
  parent_id  INTEGER REFERENCES locations(id),
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_locations_kind_title
  ON locations(kind, lower(title));

CREATE TABLE IF NOT EXISTS categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  code       TEXT,
  icon_path  TEXT,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS measures (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL COLLATE NOCASE UNIQUE,
  abbreviation TEXT,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS brands (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL COLLATE NOCASE UNIQUE,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS banks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  type         TEXT NOT NULL DEFAULT 'Non Merchant'
               CHECK (type IN ('Non Merchant', 'Merchant')),
  charges_rate INTEGER NOT NULL DEFAULT 0,
  description  TEXT,
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL,
  updated_at   TEXT,
  created_by   INTEGER,
  updated_by   INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_banks_name_type ON banks(lower(trim(name)), type);

CREATE TABLE IF NOT EXISTS accounts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  code            TEXT,
  title           TEXT NOT NULL,
  classification  TEXT NOT NULL DEFAULT 'Asset'
                  CHECK (classification IN ('Asset', 'Liability', 'Equity', 'Income', 'Expense', 'Shareholder')),
  parent_id       INTEGER REFERENCES accounts(id),
  is_expense      INTEGER NOT NULL DEFAULT 0,
  is_shareholder  INTEGER NOT NULL DEFAULT 0,
  opening_balance INTEGER NOT NULL DEFAULT 0,
  active          INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL,
  updated_at      TEXT,
  created_by      INTEGER,
  updated_by      INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_accounts_code
  ON accounts(lower(trim(code))) WHERE code IS NOT NULL AND trim(code) <> '';

CREATE TABLE IF NOT EXISTS customers (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_date TEXT NOT NULL,
  customer_group_id INTEGER REFERENCES customer_groups(id),
  account_title     TEXT,
  manual_code       TEXT,
  ntn               TEXT,
  cnic              TEXT,
  first_name        TEXT NOT NULL,
  last_name         TEXT,
  father_name       TEXT,
  mobile            TEXT NOT NULL,
  mobile2           TEXT,
  email             TEXT,
  telephone         TEXT,
  sector_id         INTEGER REFERENCES locations(id),
  area_id           INTEGER REFERENCES locations(id),
  zone_id           INTEGER REFERENCES locations(id),
  city_id           INTEGER REFERENCES locations(id),
  country_id        INTEGER REFERENCES locations(id),
  address           TEXT,
  is_cash           INTEGER NOT NULL DEFAULT 1,
  bank_name         TEXT,
  bank_title        TEXT,
  bank_account_number TEXT,
  notes             TEXT,
  image_path        TEXT,
  active            INTEGER NOT NULL DEFAULT 1,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  created_by        INTEGER,
  updated_by        INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_customers_manual_code
  ON customers(lower(trim(manual_code)))
  WHERE manual_code IS NOT NULL AND trim(manual_code) <> '';
CREATE INDEX IF NOT EXISTS ix_customers_name ON customers(first_name, last_name);
CREATE INDEX IF NOT EXISTS ix_customers_mobile ON customers(mobile);
CREATE INDEX IF NOT EXISTS ix_customers_cnic ON customers(cnic);
CREATE INDEX IF NOT EXISTS ix_customers_created ON customers(created_at);

CREATE TABLE IF NOT EXISTS suppliers (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier_group_id INTEGER REFERENCES supplier_groups(id),
  account_title     TEXT,
  mobile            TEXT NOT NULL,
  ntn               TEXT,
  cnic              TEXT,
  bank_name         TEXT,
  bank_title        TEXT,
  bank_account_number TEXT,
  first_name        TEXT NOT NULL,
  last_name         TEXT,
  email             TEXT,
  telephone         TEXT,
  city_id           INTEGER REFERENCES locations(id),
  address           TEXT,
  active            INTEGER NOT NULL DEFAULT 1,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  created_by        INTEGER,
  updated_by        INTEGER
);
CREATE INDEX IF NOT EXISTS ix_suppliers_name ON suppliers(first_name, last_name);
CREATE INDEX IF NOT EXISTS ix_suppliers_mobile ON suppliers(mobile);
CREATE INDEX IF NOT EXISTS ix_suppliers_email ON suppliers(email);

CREATE TABLE IF NOT EXISTS employees (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_date TEXT NOT NULL,
  employee_code     TEXT,
  account_title     TEXT,
  designation       TEXT,
  salary_type       TEXT NOT NULL DEFAULT 'Monthly'
                    CHECK (salary_type IN ('Monthly', 'Daily', 'Commission', 'Salary + Commission')),
  salary_amount     INTEGER NOT NULL DEFAULT 0,
  commission_amount INTEGER NOT NULL DEFAULT 0,
  first_name        TEXT NOT NULL,
  last_name         TEXT,
  email             TEXT,
  mobile            TEXT,
  telephone         TEXT,
  address           TEXT,
  city_id           INTEGER REFERENCES locations(id),
  bank_name         TEXT,
  bank_title        TEXT,
  bank_account      TEXT,
  image_path        TEXT,
  active            INTEGER NOT NULL DEFAULT 1,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  created_by        INTEGER,
  updated_by        INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_employees_code
  ON employees(lower(trim(employee_code)))
  WHERE employee_code IS NOT NULL AND trim(employee_code) <> '';
CREATE INDEX IF NOT EXISTS ix_employees_name ON employees(first_name, last_name);

CREATE TABLE IF NOT EXISTS items (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id       INTEGER REFERENCES categories(id),
  manual_code       TEXT,
  title             TEXT NOT NULL,
  description       TEXT,
  measure_id        INTEGER REFERENCES measures(id),
  brand_id          INTEGER REFERENCES brands(id),
  barcode           TEXT,
  stock_qty         INTEGER NOT NULL DEFAULT 0,
  purchase_price    INTEGER NOT NULL DEFAULT 0,
  sale_price        INTEGER NOT NULL DEFAULT 0,
  purchase_fixed    INTEGER NOT NULL DEFAULT 0,
  sale_fixed        INTEGER NOT NULL DEFAULT 0,
  sale_discount     INTEGER NOT NULL DEFAULT 0,
  min_sale_price    INTEGER NOT NULL DEFAULT 0,
  min_qty           INTEGER NOT NULL DEFAULT 0,
  comments          TEXT,
  scan_type         TEXT NOT NULL DEFAULT 'General'
                    CHECK (scan_type IN ('General', 'Barcode', 'Manual')),
  custom_1          TEXT,
  custom_2          TEXT,
  custom_3          TEXT,
  image_path        TEXT,
  active            INTEGER NOT NULL DEFAULT 1,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  created_by        INTEGER,
  updated_by        INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_items_manual_code
  ON items(lower(trim(manual_code)))
  WHERE manual_code IS NOT NULL AND trim(manual_code) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS ux_items_barcode
  ON items(lower(trim(barcode)))
  WHERE barcode IS NOT NULL AND trim(barcode) <> '';
CREATE INDEX IF NOT EXISTS ix_items_title ON items(title);
CREATE INDEX IF NOT EXISTS ix_items_stock ON items(stock_qty);
CREATE INDEX IF NOT EXISTS ix_items_category ON items(category_id);
CREATE INDEX IF NOT EXISTS ix_items_brand ON items(brand_id);

CREATE TABLE IF NOT EXISTS stock_movements (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     INTEGER NOT NULL REFERENCES items(id),
  qty_change  INTEGER NOT NULL,
  qty_before  INTEGER NOT NULL,
  qty_after   INTEGER NOT NULL,
  source      TEXT NOT NULL,
  source_ref  TEXT,
  reason      TEXT,
  user_id     INTEGER,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_stock_movements_item ON stock_movements(item_id, created_at);

CREATE TABLE IF NOT EXISTS price_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     INTEGER NOT NULL REFERENCES items(id),
  before_json TEXT,
  after_json  TEXT,
  reason      TEXT,
  user_id     INTEGER,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_price_history_item ON price_history(item_id, created_at);

CREATE TABLE IF NOT EXISTS account_movements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  amount     INTEGER NOT NULL,
  direction  TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  source     TEXT NOT NULL DEFAULT 'manual',
  source_ref TEXT,
  note       TEXT,
  user_id    INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_account_movements_account ON account_movements(account_id, created_at);

CREATE TABLE IF NOT EXISTS stock_audits (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT NOT NULL UNIQUE,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized')),
  scope        TEXT NOT NULL DEFAULT 'all',
  note         TEXT,
  created_by   INTEGER,
  created_at   TEXT NOT NULL,
  finalized_by INTEGER,
  finalized_at TEXT
);

CREATE TABLE IF NOT EXISTS stock_audit_lines (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_id               INTEGER NOT NULL REFERENCES stock_audits(id) ON DELETE CASCADE,
  item_id                INTEGER NOT NULL REFERENCES items(id),
  system_qty             INTEGER NOT NULL,
  counted_qty            INTEGER,
  variance               INTEGER,
  adjustment_movement_id INTEGER REFERENCES stock_movements(id),
  UNIQUE (audit_id, item_id)
);
CREATE INDEX IF NOT EXISTS ix_stock_audit_lines_audit ON stock_audit_lines(audit_id);

CREATE TABLE IF NOT EXISTS audit_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id    INTEGER,
  actor_name  TEXT,
  at          TEXT NOT NULL,
  entity      TEXT NOT NULL,
  record_id   TEXT,
  action      TEXT NOT NULL,
  before_json TEXT,
  after_json  TEXT,
  reason      TEXT
);
CREATE INDEX IF NOT EXISTS ix_audit_events_at ON audit_events(at);
CREATE INDEX IF NOT EXISTS ix_audit_events_entity ON audit_events(entity, record_id);
CREATE INDEX IF NOT EXISTS ix_audit_events_actor ON audit_events(actor_id);

CREATE TABLE IF NOT EXISTS shortcut_links (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  label      TEXT NOT NULL,
  route      TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backup_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  filename   TEXT NOT NULL,
  path       TEXT,
  size_bytes INTEGER,
  status     TEXT NOT NULL,
  message    TEXT,
  user_id    INTEGER,
  created_at TEXT NOT NULL
);
