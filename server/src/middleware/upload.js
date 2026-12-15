import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { getDb, nowIso } from '../db/database.js';
import { unprocessable } from '../core/errors.js';

const ALLOWED = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
  ['image/x-icon', '.ico'],
  ['image/vnd.microsoft.icon', '.ico'],
]);

const storage = multer.memoryStorage();

export const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED.has(file.mimetype)) {
      cb(unprocessable('Unsupported image type. Use PNG, JPEG, WEBP, GIF or ICO.'));
      return;
    }
    cb(null, true);
  },
});

export async function storeUpload(file) {
  const ext = ALLOWED.get(file.mimetype) || '.img';
  const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
  await getDb()
    .prepare('INSERT INTO uploaded_files (name, content_type, data, size_bytes, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(name, file.mimetype, file.buffer, file.size, nowIso());
  return name;
}

export async function readUpload(name) {
  return getDb().prepare('SELECT content_type, data FROM uploaded_files WHERE name = ?').get(name);
}

export async function deleteUpload(name) {
  await getDb().prepare('DELETE FROM uploaded_files WHERE name = ?').run(name);
}

export function safeUploadName(name) {
  const base = path.basename(String(name || ''));
  return base === String(name || '') && /^[A-Za-z0-9._-]+$/.test(base) ? base : null;
}

