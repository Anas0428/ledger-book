import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { PAKISTAN_CITIES } from '../meta/pakistanCities.js';

const { Pool, types } = pg;

// COUNT(*)/SUM() over integer columns return int8; expose them as JS numbers.
types.setTypeParser(20, (value) => (value === null ? null : Number(value)));

const als = new AsyncLocalStorage();
let pool = null;

// Errors that usually mean the database is still waking up or briefly
// unreachable. The API reports these as retryable so the client can keep the
// loading state on screen instead of flashing an error.
const TRANSIENT_DB_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  '08000',
  '08001',
  '08003',
  '08006',
  '57P01',
  '57P02',
  '57P03',
  '53300',
  '57014',
]);

export function isTransientDbError(error) {
  if (!error) return false;
  if (error.code && TRANSIENT_DB_CODES.has(String(error.code))) return true;
  const message = String(error.message || '').toLowerCase();
  return (
    message.includes('timeout exceeded when trying to connect') ||
    message.includes('connection timeout') ||
    message.includes('connection terminated') ||
    message.includes('connection refused') ||
    message.includes('starting up') ||
    message.includes('too many clients') ||
    message.includes('too many connections') ||
    message.includes('statement timeout')
  );
}

function connectionString() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL || null;
}

export function getPool() {
  if (!pool) {
    const raw = connectionString();
    if (!raw) throw new Error('DATABASE_URL is not configured.');
    // node-postgres does not support channel_binding; ssl is enforced below
    // for hosted databases while local scratch PostgreSQL servers work without it.
    const url = new URL(raw);
    url.search = '';
    const host = url.hostname;
    const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host) || process.env.PGSSLMODE === 'disable';
    pool = new Pool({
      connectionString: url.toString(),
      ssl: local ? false : { rejectUnauthorized: false },
      max: Number(process.env.PGPOOL_MAX || 5),
      idleTimeoutMillis: 10_000,
      // Hosted databases can be suspended between requests. Give them time to
      // wake up instead of failing the first query after a few seconds.
      connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 25_000),
      statement_timeout: Number(process.env.PG_STATEMENT_TIMEOUT_MS || 40_000),
      idle_in_transaction_session_timeout: 20_000,
      application_name: 'gtex',
      allowExitOnIdle: true,
    });
    pool.on('error', (error) => {
      console.error('[pg] idle client error', error);
    });
  }
  return pool;
}

/** Convert SQLite-style `?` placeholders to pg `$n` parameters. */
function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

function runner() {
  return als.getStore() || getPool();
}

const db = {
  prepare(sql) {
    const text = toPg(sql);
    return {
      get: async (...args) => (await runner().query(text, args)).rows[0],
      all: async (...args) => (await runner().query(text, args)).rows,
      run: async (...args) => {
        const result = await runner().query(text, args);
        return { changes: result.rowCount, lastInsertRowid: result.rows[0]?.id };
      },
    };
  },
  async exec(sql) {
    for (const statement of String(sql).split(';').map((s) => s.trim()).filter(Boolean)) {
      await runner().query(statement, []);
    }
  },
};

export function getDb() {
  return db;
}

export function openDb() {
  getPool();
  return db;
}

export async function closeDb() {
  if (!pool) return;
  await pool.end();
  pool = null;
}

export async function tx(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await als.run(client, () => fn());
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* connection may already be broken */
    }
    throw error;
  } finally {
    client.release();
  }
}

let schemaPromise = null;

async function syncPakistanCities() {
  const existingRows = await db
    .prepare("SELECT lower(trim(title)) AS key FROM locations WHERE kind = 'city'")
    .all();
  const existing = new Set(existingRows.map((row) => row.key));
  const missing = PAKISTAN_CITIES.filter((city) => !existing.has(city.name.toLowerCase()));
  if (!missing.length) return;
  const country = await db
    .prepare("SELECT id FROM locations WHERE kind = 'country' AND lower(trim(title)) = 'pakistan' LIMIT 1")
    .get();
  const parentId = country?.id ?? null;
  const createdAt = nowIso();
  const placeholders = missing.map(() => "('city', ?, ?, 1, ?)").join(', ');
  await db
    .prepare(
      `INSERT INTO locations (kind, title, parent_id, active, created_at)
       VALUES ${placeholders}
       ON CONFLICT DO NOTHING`,
    )
    .run(...missing.flatMap((city) => [city.name, parentId, createdAt]));
}

/** Apply schema.pg.sql once per process. All statements are idempotent. */
export function ensureSchema() {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const schemaPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.pg.sql');
      await db.exec(fs.readFileSync(schemaPath, 'utf8'));
      await syncPakistanCities();
    })();
    schemaPromise.catch(() => {
      schemaPromise = null;
    });
  }
  return schemaPromise;
}

export function nowIso() {
  return new Date().toISOString();
}

export function todayIso() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
