import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { DB_PATH, ensureDataDirs } from '../config.js';

const schemaPath = new URL('./schema.sql', import.meta.url);
const schema = fs.readFileSync(schemaPath, 'utf8');

let db = null;

export function openDb(file = DB_PATH) {
  if (db) return db;
  ensureDataDirs();
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  db.exec(schema);
  return db;
}

export function getDb() {
  return db || openDb();
}

export function closeDb() {
  if (!db) return;
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    /* best effort */
  }
  db.close();
  db = null;
}

export function tx(fn) {
  return getDb().transaction(fn)();
}

export function nowIso() {
  return new Date().toISOString();
}

export function todayIso() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
