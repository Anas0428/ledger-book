import path from 'node:path';
import crypto from 'node:crypto';
import archiver from 'archiver';
import AdmZip from 'adm-zip';
import { getDb, nowIso, todayIso, tx } from '../db/database.js';
import { getSetting, saveSetting, invalidateSettingsCache } from '../core/settings.js';
import { clearSessionCache } from './authService.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, notFound, unprocessable } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';

let running = false;

// Insert order respects foreign keys for restore.
const TABLES = [
  'users',
  'sessions',
  'settings',
  'company_profile',
  'customer_groups',
  'supplier_groups',
  'locations',
  'categories',
  'measures',
  'brands',
  'banks',
  'accounts',
  'customers',
  'suppliers',
  'employees',
  'items',
  'sales_transactions',
  'sale_lines',
  'purchase_transactions',
  'purchase_lines',
  'slips',
  'slip_revisions',
  'stock_movements',
  'price_history',
  'account_movements',
  'expense_account_mappings',
  'stock_audits',
  'stock_audit_lines',
  'audit_events',
  'shortcut_links',
  'backup_logs',
  'uploaded_files',
];

const BYTETABLES = new Set(['uploaded_files', 'slips', 'slip_revisions']);
const BYTE_COLUMNS = {
  uploaded_files: ['data'],
  slips: ['pdf_data'],
  slip_revisions: ['pdf_data'],
};

function bufferToBase64(table, row) {
  const out = { ...row };
  for (const column of BYTE_COLUMNS[table] || []) {
    if (out[column] != null && Buffer.isBuffer(out[column])) out[column] = out[column].toString('base64');
  }
  return out;
}

function base64ToBuffer(table, column, value) {
  if (BYTETABLES.has(table) && (BYTE_COLUMNS[table] || []).includes(column) && typeof value === 'string') {
    return Buffer.from(value, 'base64');
  }
  return value;
}

function assertBackup(user, action = 'create') {
  const perm = action === 'restore' ? 'backup.restore' : action === 'create' ? 'backup.create' : 'backup.read';
  if (!hasPermission(user, perm)) throw forbidden(`You do not have permission to ${action} backups.`);
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
}

async function logBackup({ filename, size, status, message, userId }) {
  await getDb()
    .prepare(
      `INSERT INTO backup_logs (filename, path, size_bytes, status, message, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(filename, null, size, status, message, userId ?? null, nowIso());
}

const NO_ID_TABLES = new Set(['settings', 'uploaded_files']);
// Self-referential columns are cleared during restore and re-applied after every
// row exists, so a parent created after its child still restores cleanly.
const DEFERRED_REFS = {
  accounts: ['parent_id'],
  locations: ['parent_id'],
};

async function dumpDatabase() {
  const tables = {};
  for (const table of TABLES) {
    // Deterministic id order keeps self-references (account parent/reversal rows) insertable on restore.
    const orderBy = NO_ID_TABLES.has(table) ? '' : ' ORDER BY id';
    const rows = await getDb().prepare(`SELECT * FROM ${table}${orderBy}`).all();
    if (BYTETABLES.has(table)) {
      tables[table] = rows.map((row) => bufferToBase64(table, row));
    } else {
      tables[table] = rows;
    }
  }
  return tables;
}

function zipBuffer(entries) {
  return new Promise((resolve, reject) => {
    const archive = archiver('zip', { zlib: { level: 6 } });
    const chunks = [];
    archive.on('data', (chunk) => chunks.push(chunk));
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    archive.on('warning', (err) => {
      if (err.code !== 'ENOENT') reject(err);
    });
    archive.on('error', reject);
    for (const [name, content] of Object.entries(entries)) {
      archive.append(content, { name });
    }
    archive.finalize();
  });
}

async function storeBackupFile(filename, buffer, userId) {
  await getDb()
    .prepare('INSERT INTO backup_files (filename, data, size_bytes, created_at, user_id) VALUES (?, ?, ?, ?, ?)')
    .run(filename, buffer, buffer.length, nowIso(), userId ?? null);
}

async function pruneBackups() {
  const retention = Math.max(1, Number(getSetting('backup.retention')) || 14);
  await getDb().prepare(
    `DELETE FROM backup_files WHERE id NOT IN (
       SELECT id FROM backup_files ORDER BY created_at DESC, id DESC LIMIT ?
     )`,
  ).run(retention);
}

export async function createBackup(actor, { type = 'manual', internal = false } = {}) {
  assertBackup(actor, 'create');
  if (running && !internal) throw unprocessable('A backup operation is already running.');
  if (!internal) running = true;
  const filename = `${type === 'safety' ? 'safety-backup' : 'backup'}-${type === 'safety' ? crypto.randomBytes(3).toString('hex') + '-' : ''}${stamp()}.zip`;
  try {
    const tables = await dumpDatabase();
    const manifest = {
      application: 'Ledger Book',
      version: 2,
      createdAt: nowIso(),
      type,
      database: 'postgres',
      tables: Object.keys(tables),
    };
    const buffer = await zipBuffer({
      'ledger.json': JSON.stringify({ manifest, tables }),
      'manifest.json': JSON.stringify(manifest, null, 2),
    });

    const zip = new AdmZip(buffer);
    const names = zip.getEntries().map((e) => e.entryName);
    if (!names.includes('ledger.json')) throw new Error('Backup verification failed: archive missing data');

    await storeBackupFile(filename, buffer, actor.id);
    await logBackup({ filename, size: buffer.length, status: 'success', message: 'Backup verified', userId: actor.id });
    await pruneBackups();

    await recordAudit({
      actor,
      entity: 'backup',
      recordId: filename,
      action: 'backup',
      after: { filename, size_bytes: buffer.length, type },
    });
    return { filename, size: buffer.length, entries: names.length, type };
  } catch (error) {
    try {
      await logBackup({ filename, size: 0, status: 'failed', message: error.message, userId: actor.id });
    } catch {
      /* ignore logging failure */
    }
    throw error;
  } finally {
    if (!internal) running = false;
  }
}

export async function listBackups(user) {
  assertBackup(user, 'read');
  const rows = await getDb()
    .prepare('SELECT filename, size_bytes, created_at FROM backup_files ORDER BY created_at DESC, id DESC')
    .all();
  const backups = rows.map((row) => ({
    filename: row.filename,
    size_bytes: Number(row.size_bytes),
    created_at: row.created_at,
    type: row.filename.startsWith('safety-backup') ? 'safety' : 'backup',
  }));
  return { directory: 'PostgreSQL (Neon)', backups };
}

export async function restoreBackup(filename, actor) {
  assertBackup(actor, 'restore');
  if (running) throw unprocessable('Another backup or restore operation is running.');
  const safe = path.basename(String(filename || ''));
  if (safe !== String(filename || '') || !/\.zip$/i.test(safe)) {
    throw unprocessable('Select a valid backup file.');
  }
  const stored = await getDb().prepare('SELECT data FROM backup_files WHERE filename = ?').get(safe);
  if (!stored) throw notFound('Backup file not found');

  const zip = new AdmZip(stored.data);
  const entry = zip.getEntry('ledger.json');
  if (!entry) throw unprocessable('The backup does not contain a Ledger Book database.');
  const payload = JSON.parse(entry.getData().toString('utf8'));
  const tables = payload?.tables;
  if (!tables || typeof tables !== 'object' || !Array.isArray(tables.users)) {
    throw unprocessable('The backup file is not a valid Ledger Book backup.');
  }

  running = true;
  try {
    const safetyFile = await createBackup(actor, { type: 'safety', internal: true });

    await tx(async () => {
      // Truncate everything except backup_files, then reload rows in FK order.
      const targets = TABLES.filter((t) => t !== 'backup_files');
      await getDb().prepare(`TRUNCATE TABLE ${targets.join(', ')} RESTART IDENTITY CASCADE`).run();
      const deferredUpdates = [];
      for (const table of targets) {
        const rows = tables[table];
        if (!Array.isArray(rows) || !rows.length) continue;
        for (const row of rows) {
          const deferredColumns = DEFERRED_REFS[table] || [];
          for (const column of deferredColumns) {
            if (row[column] !== undefined && row[column] !== null) {
              deferredUpdates.push({ table, column, id: row.id, value: row[column] });
            }
          }
          const keys = Object.keys(row).filter((k) => !deferredColumns.includes(k));
          const values = keys.map((k) => base64ToBuffer(table, k, row[k]));
          await getDb()
            .prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`)
            .run(...values);
        }
      }
      for (const pending of deferredUpdates) {
        await getDb()
          .prepare(`UPDATE ${pending.table} SET ${pending.column} = ? WHERE id = ?`)
          .run(pending.value, pending.id);
      }
      // Restored rows carry explicit ids; advance each serial sequence past
      // the max id so subsequent inserts do not collide.
      const idTables = await getDb()
        .prepare(
          `SELECT table_name AS name FROM information_schema.columns
           WHERE table_schema = 'public' AND column_name = 'id'`,
        )
        .all();
      const idSet = new Set(idTables.map((r) => r.name));
      for (const table of targets) {
        if (!idSet.has(table)) continue;
        await getDb().prepare(
          `SELECT setval(s.seq,
             GREATEST(COALESCE((SELECT MAX(id) FROM ${table}), 1), 1),
             (SELECT COUNT(*) > 0 FROM ${table}))
           FROM (SELECT pg_get_serial_sequence('${table}', 'id') AS seq) s
           WHERE s.seq IS NOT NULL`,
        ).run();
      }
      await getDb().prepare('DELETE FROM sessions').run();
    });

    invalidateSettingsCache();
    clearSessionCache();

    await recordAudit({
      actor,
      entity: 'backup',
      recordId: safe,
      action: 'restore',
      after: { filename: safe, safety_backup: safetyFile.filename },
    });
    return {
      ok: true,
      message: 'Backup restored. All sessions were signed out; sign in again.',
      safety_backup: safetyFile.filename,
      signed_out: true,
    };
  } finally {
    running = false;
  }
}

export async function maybeRunAutoBackup(actor = { id: null, username: 'system', full_name: 'Automatic backup' }) {
  if (!getSetting('backup.auto_enabled')) return null;
  const now = new Date();
  const hour = Number(getSetting('backup.hour')) || 2;
  if (now.getHours() < hour) return null;
  if (getSetting('backup.last_run') === todayIso()) return null;
  const result = await createBackup(actor, { type: 'auto' });
  await saveSetting('backup.last_run', todayIso(), actor.id);
  return result;
}
