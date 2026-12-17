import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(here, '..');
export const PROJECT_ROOT = path.resolve(SERVER_ROOT, '..');

export const PORT = Number(process.env.PORT || 4000);
export const HOST = process.env.HOST || '127.0.0.1';
export const DATA_DIR = path.resolve(
  process.env.GTEX_DATA || process.env.LEDGER_BOOK_DATA || path.join(SERVER_ROOT, 'data'),
);
export const DB_PATH = path.resolve(
  process.env.GTEX_DB || process.env.LEDGER_BOOK_DB || path.join(DATA_DIR, 'ledger.db'),
);
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const DEFAULT_BACKUP_DIR = path.join(DATA_DIR, 'backups');
export const WEB_DIST = path.resolve(PROJECT_ROOT, 'web', 'dist');
export const SESSION_COOKIE = 'lb_session';
export const SESSION_ABSOLUTE_DAYS = 7;
export const IS_TEST = process.env.NODE_ENV === 'test';

export function ensureDataDirs() {
  for (const dir of [DATA_DIR, UPLOAD_DIR, DEFAULT_BACKUP_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
