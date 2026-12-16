# Ledger Book

Ledger Book is a local-first business management system for a single workstation. It keeps the database, uploaded images and backups on the local machine, runs without an internet connection, and records every stock, price, account and master-data change in an append-only audit trail.

The application implements the modules described in `../SRS.pdf`: company profile, users, banks, suppliers, customers, employees, categories, items, stock audits, measures, brands, search rate, chart of accounts, expense accounts, shareholders accounts, shortcut links, misc. settings, audit trail and backup/restore.

## Stack

- **Server** – Node.js, Express 4, better-sqlite3 (SQLite), scrypt password hashing, opaque session cookies.
- **Web** – React 19, Vite, React Router, Lucide icons, plain CSS.
- **Tests** – `node:test` for unit and HTTP integration tests.
- **Money** – integer minor units everywhere (`money` ×100, `qty` ×1000, `percent` ×100). No binary floating-point is persisted.

## Requirements

- Node.js 20 or newer (Node 24 is used during development).
- Windows, macOS or Linux. The workstation does not need a network connection.
- A local folder writable by the signed-in user for the database, attachments and backups.

## Quick start

```powershell
cd D:\ledger-book
npm install
npm run dev
```

`npm run dev` starts:

- the API on `http://127.0.0.1:4000`
- the Vite dev server on `http://127.0.0.1:5173` (proxying `/api` to the API)

Open the Vite URL during development.

### Production mode

```powershell
npm run build
npm start
```

The server serves the built web app and API together at `http://127.0.0.1:4000`.

### First sign-in

| Username | Password |
| --- | --- |
| `admin` | `Ledger#2026!Secure` |

Change the administrator password immediately from **Change password**. New passwords require at least the configured minimum length (default 8) with at least one letter and one number.

To load sample customers, suppliers, an employee and five items before starting, run:

```powershell
npm run seed:demo
```

The demo seed is skipped when customer records already exist. To start from an empty installation, stop the server, delete `server/data`, and start it again.

## Data location

By default everything is stored under `server/data`:

| Path | Content |
| --- | --- |
| `server/data/ledger.db` | SQLite database (WAL mode) |
| `server/data/uploads/` | Item, category and company images |
| `server/data/backups/` | Verified ZIP backups |

Override the location with environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | API / production web port |
| `HOST` | `127.0.0.1` | Interface to bind (keep loopback for a single workstation) |
| `LEDGER_BOOK_DATA` | `server/data` | Folder for database, uploads and backups |
| `LEDGER_BOOK_DB` | `<data>/ledger.db` | Explicit database file path |
| `NODE_ENV` | – | Set to `test` to relax production-only headers during tests |

Use one data folder per workstation and include it in any machine-level backup plan. The in-app backup is the reliable way to move a complete installation.

## Features

### Settings dashboard and master data

- Company profile with logo, contact details, currency, locale and date format.
- User accounts with roles (`admin`, `manager`, `operator`, `stock`), activation and password resets.
- Customers, suppliers and employees with groups, locations, CNIC/NTN/mobile validation, bank details and salary records.
- Banks, categories, measures and brands.
- Chart of accounts, expense accounts and shareholders accounts with opening balances and ledger movements.
- Shortcut links shown in the top bar.
- Misc. settings for validation rules, item field labels, password policy, idle timeout, page size and backup behaviour.

All master records support list, search, filters, pagination, CSV/PDF export, create, edit, soft archive and restore. Manual codes, employee codes and item barcodes are unique. Archived records stay referenced by history.

### Items and stock

- Items store purchase/sale prices, minimum sale price, discount, minimum quantity, custom fields and an image.
- Opening stock is recorded as an identified movement when the item is created.
- Later stock changes happen only through **stock adjustments** or **stock audits**; `stock_qty` is read-only.
- Each movement records quantity before/after, source, reason, user and timestamp.
- Price changes are written to a separate price history with the user and reason.
- The search-rate screen shows price, margin and margin percentage.
- Demand list shows active items at or below their minimum quantity.

### Stock audit process

1. Start an audit for all items, one category or selected items.
2. Enter physical counts; variance is calculated against the system quantity at audit start.
3. Save counts as often as needed while the audit is a draft.
4. Finalize to post adjustment movements. Uncounted lines require explicit confirmation to use system quantities.
5. Finalized audits are immutable and appear in the audit trail.

### Accounts

Accounts have a code, classification, opening balance and expense/shareholder flags. Balance movements are appended with a date, direction, amount, reason and user. The ledger shows opening balance, movements, totals and closing balance.

### Audit trail

Every create, update, archive, restore, stock adjustment, price change, account movement, sign-in, failed sign-in, password change, backup and restore is recorded with actor, timestamp, entity, record id and before/after snapshots. Passwords, tokens and hashes are removed before payloads are stored. Events can be filtered by entity, action, actor and date, and exported to CSV.

### Backup and restore

- Manual backup creates a ZIP containing a consistent SQLite snapshot (`VACUUM INTO`), the `uploads` folder and a manifest.
- The ZIP is verified before being accepted.
- Restore validates the archive, checks database integrity, creates a **safety backup** of the current state, replaces the database and attachments, clears all sessions and requires a fresh sign-in.
- Optional automatic daily backup at a configured hour, with a retention count.
- Backup activity is logged in the database and shown on the Backup & restore screen.

### Exports

List screens export the active filtered result set:

- **CSV** – UTF-8 with BOM, spreadsheet-formula sanitising and exact money/quantity formatting.
- **PDF** – branded landscape report generated with PDFKit, with continuation pages.

XLSX export is intentionally not implemented; the SRS marks it optional.

Sales and purchase transaction workflows are outside this SRS baseline, so the fixed purchase/sale price flags are stored, displayed and audited, but no transaction engine enforces them yet.

## Roles

| Permission area | Admin | Manager | Operator | Stock |
| --- | --- | --- | --- | --- |
| Master data read/write | ✓ | ✓ | ✓ | ✓ |
| Master data archive/restore | ✓ | ✓ | – | – |
| Stock audits | ✓ | ✓ | create/count | full |
| Accounts read/write | ✓ | ✓ | read | read |
| Audit trail | ✓ | ✓ | – | ✓ |
| Backup create/restore | ✓ | read/create | – | – |
| Users, settings management | ✓ | settings read | settings read | settings read |

Permissions are enforced on the server; the UI only hides controls the current role cannot use.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | API with watch mode + Vite dev server |
| `npm run build` | Build the React app into `web/dist` |
| `npm start` | Production server + built web app |
| `npm test` | Unit and HTTP integration tests |
| `npm run seed` | Create the baseline admin, company profile and reference data (idempotent) |
| `npm run seed:demo` | Baseline plus demo customers, suppliers and items |

The server seeds missing baseline data automatically on startup.

## Project layout

```
ledger-book/
├─ server/
│  ├─ src/
│  │  ├─ core/          money, validation, password, settings, permissions, audit, errors
│  │  ├─ db/            schema.sql, connection, seed
│  │  ├─ meta/          resource and field metadata driving CRUD, lists and exports
│  │  ├─ middleware/    session loading, CSRF guard, uploads, error handling
│  │  ├─ routes/        auth, meta, resources, users, settings, company, audit, backup, stock audits
│  │  └─ services/      master data, accounts, stock audits, exports, backups, dashboard, auth
│  └─ tests/            money, password, validation and API/backup integration tests
└─ web/
   └─ src/
      ├─ components/    layout, generic list/form, modal, pagination, upload, badges
      ├─ context/       auth, metadata, toasts
      ├─ pages/         dashboards, modules, stock audits, accounts, users, audit, backup
      └─ styles.css     all application styling
```

The API is `/api`, with camelCase resource keys (`expenseAccounts`, `shareholderAccounts`, `shortcutLinks`, `customerGroups`, `supplierGroups`). Browser routes use kebab-case where appropriate (`/expense-accounts`, `/shareholders-accounts`).

## Testing

```powershell
npm test
```

The suite covers:

- exact money/quantity/percentage conversion and rounding;
- scrypt hashing, verification and token generation;
- configurable CNIC, NTN, mobile, date and password validation;
- unauthenticated and missing-CSRF rejection;
- customer/item CRUD, unique constraints, soft archive and restore;
- opening stock, stock adjustments, history and price history;
- stock audit counting, variance posting and finalization guards;
- CSV/PDF export and export filters;
- audit listing, filtering and CSV export;
- settings and company-profile validation;
- role-based denial of privileged endpoints;
- password change session invalidation;
- backup creation, filename validation and full restore with safety backup.

Tests use an isolated temporary database and never touch `server/data`.

## Security notes

- Passwords are stored as salted scrypt verifiers, never reversibly.
- Sessions are opaque random tokens stored hashed in SQLite, sent in an `httpOnly`, `SameSite=Lax` cookie, with an absolute 7-day lifetime and a configurable idle timeout.
- State-changing requests require the `X-Requested-With: ledger-book` header in addition to the same-site cookie.
- Login attempts are rate-limited per address/username.
- The app binds to loopback by default. Do not expose it to an untrusted network without adding TLS and a reverse proxy.
- Uploads are restricted by type and size (5 MB), and exports sanitise spreadsheet formula prefixes.

## Troubleshooting

- **Port already in use** – stop the other process or set `PORT` before `npm start`.
- **`better-sqlite3` fails to load after changing Node versions** – run `npm rebuild better-sqlite3`.
- **Blank page in production** – run `npm run build` first; `npm start` expects `web/dist`.
- **Forgot the admin password** – stop the server and restore a backup, or use a fresh data folder and run `npm run seed` to recreate the default administrator.
