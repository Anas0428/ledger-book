import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import archiver from 'archiver';
import AdmZip from 'adm-zip';
import Database from 'better-sqlite3';
import { DB_PATH, DATA_DIR, DEFAULT_BACKUP_DIR, UPLOAD_DIR } from '../config.js';
import { getDb, closeDb, openDb, nowIso, todayIso } from '../db/database.js';
import { getSetting, saveSetting } from '../core/settings.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, notFound, unprocessable } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';

let running = false;

function assertBackup(user, action = 'create') {
  const perm = action === 'restore' ? 'backup.restore' : action === 'create' ? 'backup.create' : 'backup.read';
  if (!hasPermission(user, perm)) throw forbidden(`You do not have permission to ${action} backups.`);
}

export function backupDestination() {
  const custom = String(getSetting('backup.destination') || '').trim();
  const dir = custom ? path.resolve(custom) : DEFAULT_BACKUP_DIR;
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
}

function logBackup({ filename, filePath, size, status, message, userId }) {
  getDb()
    .prepare(
      `INSERT INTO backup_logs (filename, path, size_bytes, status, message, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(filename, filePath, size, status, message, userId ?? null, nowIso());
}

export async function createBackup(actor, { type = 'manual', internal = false } = {}) {
  assertBackup(actor, 'create');
  if (running && !internal) throw unprocessable('A backup operation is already running.');
  if (!internal) running = true;
  const dir = backupDestination();
  const filename = `${type === 'safety' ? 'safety-backup' : 'backup'}-${type === 'safety' ? crypto.randomBytes(3).toString('hex') + '-' : ''}${stamp()}.zip`;
  const filePath = path.join(dir, filename);
  try {
    // Consistent snapshot without stopping the application.
    const snapshot = path.join(DATA_DIR, `snapshot-${crypto.randomUUID()}.db`);
    getDb().exec(`VACUUM INTO '${snapshot.replace(/'/g, "''")}'`);

    const manifest = {
      application: 'Ledger Book',
      version: 1,
      createdAt: nowIso(),
      type,
      database: 'ledger.db',
      uploads: 'uploads/',
    };

    await new Promise((resolve, reject) => {
      const output = fs.createWriteStream(filePath);
      const archive = archiver('zip', { zlib: { level: 6 } });
      output.on('close', resolve);
      output.on('error', reject);
      archive.on('warning', (err) => {
        if (err.code === 'ENOENT') return;
        reject(err);
      });
      archive.on('error', reject);
      archive.pipe(output);
      archive.file(snapshot, { name: 'ledger.db' });
      archive.directory(UPLOAD_DIR, 'uploads');
      archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' });
      archive.finalize();
    });

    fs.rmSync(snapshot, { force: true });

    const zip = new AdmZip(filePath);
    const names = zip.getEntries().map((e) => e.entryName);
    if (!names.includes('ledger.db')) throw new Error('Backup verification failed: database file missing');

    const size = fs.statSync(filePath).size;
    logBackup({ filename, filePath, size, status: 'success', message: 'Backup verified', userId: actor.id });

    const retention = Math.max(1, Number(getSetting('backup.retention')) || 14);
    const files = fs
      .readdirSync(dir)
      .filter((f) => /^backup-.*\.zip$/.test(f))
      .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    for (const old of files.slice(retention)) {
      try {
        fs.rmSync(path.join(dir, old.f), { force: true });
      } catch {
        /* retention is best effort */
      }
    }

    recordAudit({
      actor,
      entity: 'backup',
      recordId: filename,
      action: 'backup',
      after: { filename, size_bytes: size, type },
    });
    return { filename, path: filePath, size, entries: names.length, type };
  } catch (error) {
    try {
      logBackup({ filename, filePath, size: 0, status: 'failed', message: error.message, userId: actor.id });
    } catch {
      /* ignore logging failure */
    }
    if (fs.existsSync(filePath)) fs.rmSync(filePath, { force: true });
    throw error;
  } finally {
    if (!internal) running = false;
  }
}

export function listBackups(user) {
  assertBackup(user, 'read');
  const dir = backupDestination();
  const backups = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.zip'))
    .map((filename) => {
      const filePath = path.join(dir, filename);
      const stat = fs.statSync(filePath);
      return {
        filename,
        size_bytes: stat.size,
        created_at: new Date(stat.mtimeMs).toISOString(),
        type: filename.startsWith('safety-backup') ? 'safety' : 'backup',
      };
    })
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return { directory: dir, backups };
}

function copyDir(source, target) {
  if (!fs.existsSync(source)) return;
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const src = path.join(source, entry.name);
    const dest = path.join(target, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(dest, { recursive: true });
      copyDir(src, dest);
    } else {
      fs.copyFileSync(src, dest);
    }
  }
}

export async function restoreBackup(filename, actor) {
  assertBackup(actor, 'restore');
  if (running) throw unprocessable('Another backup or restore operation is running.');
  const dir = backupDestination();
  const safe = path.basename(String(filename || ''));
  if (safe !== String(filename || '') || !/\.zip$/i.test(safe)) {
    throw unprocessable('Select a valid backup file.');
  }
  const zipPath = path.join(dir, safe);
  if (!fs.existsSync(zipPath)) throw notFound('Backup file not found');

  const zip = new AdmZip(zipPath);
  const entries = zip.getEntries().map((e) => e.entryName);
  if (!entries.includes('ledger.db')) throw unprocessable('The backup does not contain a Ledger Book database.');

  const tempDir = path.join(DATA_DIR, `restore-${Date.now()}`);
  let safetyFile = null;
  running = true;
  try {
    zip.extractAllTo(tempDir, true);
    const restoredDb = path.join(tempDir, 'ledger.db');

    const probe = new Database(restoredDb, { readonly: true });
    try {
      const integrity = probe.pragma('integrity_check', { simple: true });
      if (integrity !== 'ok') throw new Error('Database integrity check failed');
      const users = probe.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get();
      if (!users) throw new Error('Backup database is not a Ledger Book database');
    } finally {
      probe.close();
    }

    // Safety copy of the current state before replacement (NFR-BKP-006).
    safetyFile = await createBackup(actor, { type: 'safety', internal: true });

    closeDb();
    fs.copyFileSync(DB_PATH, `${DB_PATH}.before-restore`);
    fs.copyFileSync(restoredDb, DB_PATH);
    for (const suffix of ['-wal', '-shm']) {
      fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
    if (fs.existsSync(path.join(tempDir, 'uploads'))) {
      fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      copyDir(path.join(tempDir, 'uploads'), UPLOAD_DIR);
    }

    openDb();
    const integrity = getDb().pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') throw new Error('Restored database failed the integrity check');
    getDb().prepare('DELETE FROM sessions').run();
    recordAudit({
      actor,
      entity: 'backup',
      recordId: safe,
      action: 'restore',
      after: { filename: safe, safety_backup: safetyFile.filename },
    });
    fs.rmSync(tempDir, { recursive: true, force: true });
    fs.rmSync(`${DB_PATH}.before-restore`, { force: true });
    return {
      ok: true,
      message: 'Backup restored. All sessions were signed out; sign in again.',
      safety_backup: safetyFile.filename,
      signed_out: true,
    };
  } catch (error) {
    try {
      closeDb();
      if (fs.existsSync(`${DB_PATH}.before-restore`)) {
        fs.copyFileSync(`${DB_PATH}.before-restore`, DB_PATH);
        for (const suffix of ['-wal', '-shm']) fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
      }
      openDb();
    } catch {
      /* recovery is best effort; the safety zip remains available */
    }
    throw error;
  } finally {
    running = false;
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

export async function maybeRunAutoBackup(actor = { id: null, username: 'system', full_name: 'Automatic backup' }) {
  if (!getSetting('backup.auto_enabled')) return null;
  const now = new Date();
  const hour = Number(getSetting('backup.hour')) || 2;
  if (now.getHours() < hour) return null;
  if (getSetting('backup.last_run') === todayIso()) return null;
  const result = await createBackup(actor, { type: 'auto' });
  saveSetting('backup.last_run', todayIso(), actor.id);
  return result;
}
