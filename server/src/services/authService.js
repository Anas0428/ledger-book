import { getDb, nowIso } from '../db/database.js';
import { hashPassword, verifyPassword, sha256, randomToken } from '../core/password.js';
import { getSetting } from '../core/settings.js';
import { recordAudit } from '../core/audit.js';
import { ROLES, permissionsFor } from '../core/permissions.js';
import { requireStrongPassword, EMAIL_RE } from '../core/validation.js';
import { unauthorized, forbidden, unprocessable, conflict, notFound, AppError } from '../core/errors.js';
import { SESSION_ABSOLUTE_DAYS } from '../config.js';

const attempts = new Map();
const WINDOW_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function rateKey(req, username) {
  return `${req.ip || 'local'}:${String(username || '').toLowerCase()}`;
}

function checkRateLimit(key) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
  attempts.set(key, list);
  if (list.length >= MAX_ATTEMPTS) {
    throw new AppError(429, 'Too many failed sign-in attempts. Try again in a few minutes.');
  }
}

function recordFailure(key) {
  const list = attempts.get(key) || [];
  list.push(Date.now());
  attempts.set(key, list);
}

function clearFailures(key) {
  attempts.delete(key);
}

export function serializeUser(user) {
  return {
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    role: user.role,
    active: Boolean(user.active),
    permissions: permissionsFor(user.role),
    created_at: user.created_at,
  };
}

export function login(username, password, req) {
  const key = rateKey(req, username);
  checkRateLimit(key);
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(String(username || '').trim());
  if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
    recordFailure(key);
    recordAudit({
      actor: user || { username: String(username || 'unknown'), full_name: 'unknown' },
      entity: 'users',
      recordId: user?.id ?? null,
      action: 'login_failed',
      reason: 'Invalid credentials or inactive account',
    });
    throw unauthorized('Invalid username or password');
  }
  clearFailures(key);
  const token = randomToken();
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_ABSOLUTE_DAYS * 24 * 60 * 60 * 1000);
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(sha256(token), user.id, now.toISOString(), now.toISOString(), expires.toISOString());
  recordAudit({ actor: user, entity: 'users', recordId: user.id, action: 'login' });
  return { token, user: serializeUser(user) };
}

export function logout(token) {
  if (!token) return;
  getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

export function userForToken(token) {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.last_seen_at, s.expires_at, u.*
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(sha256(token));
  if (!row) return null;
  const now = Date.now();
  if (!row.active || new Date(row.expires_at).getTime() < now) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    return null;
  }
  const idleMinutes = Number(getSetting('security.idle_minutes')) || 30;
  if (now - new Date(row.last_seen_at).getTime() > idleMinutes * 60 * 1000) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    return null;
  }
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(new Date(now).toISOString(), row.session_id);
  return row;
}

export function changeOwnPassword(user, currentPassword, newPassword, confirmPassword) {
  if (String(newPassword) !== String(confirmPassword)) {
    throw unprocessable('The new passwords do not match.', { confirm_password: 'Passwords do not match.' });
  }
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    throw unprocessable('Current password is incorrect.', { current_password: 'Current password is incorrect.' });
  }
  const minLength = Number(getSetting('security.min_password_length')) || 8;
  const policyError = requireStrongPassword(newPassword, minLength);
  if (policyError) throw unprocessable(policyError, { new_password: policyError });
  if (verifyPassword(newPassword, row.password_hash)) {
    throw unprocessable('Choose a password different from the current password.', {
      new_password: 'Choose a different password.',
    });
  }
  const now = nowIso();
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(
    hashPassword(newPassword),
    now,
    user.id,
    user.id,
  );
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  recordAudit({ actor: user, entity: 'users', recordId: user.id, action: 'password' });
  return { ok: true };
}

export function listUsers() {
  return getDb()
    .prepare('SELECT id, username, full_name, role, active, created_at, updated_at FROM users ORDER BY full_name COLLATE NOCASE')
    .all()
    .map((u) => ({ ...u, active: Boolean(u.active) }));
}

export function getUser(id) {
  const row = getDb()
    .prepare('SELECT id, username, full_name, role, active, created_at, updated_at FROM users WHERE id = ?')
    .get(Number(id));
  if (!row) throw notFound('User not found');
  return { ...row, active: Boolean(row.active) };
}

function assertAdminCount(exceptId = 0) {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id <> ?")
    .get(Number(exceptId));
  if (!row.n) throw unprocessable('At least one active administrator must remain.');
}

export function createUser(payload, actor) {
  const username = String(payload.username || '').trim();
  const fullName = String(payload.full_name || '').trim();
  const role = String(payload.role || 'operator');
  if (username.length < 3 || username.length > 40) {
    throw unprocessable('Username must be 3–40 characters.', { username: 'Use 3–40 characters.' });
  }
  if (!/^[A-Za-z0-9._-]+$/.test(username)) {
    throw unprocessable('Username contains unsupported characters.', {
      username: 'Use letters, numbers, dots, dashes or underscores.',
    });
  }
  if (!fullName) throw unprocessable('Full name is required.', { full_name: 'Full name is required.' });
  if (!ROLES.includes(role)) throw unprocessable('Select a valid role.', { role: 'Select a valid role.' });
  const minLength = Number(getSetting('security.min_password_length')) || 8;
  const policyError = requireStrongPassword(payload.password, minLength);
  if (policyError) throw unprocessable(policyError, { password: policyError });
  const existing = getDb().prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(username);
  if (existing) throw conflict('Username is already in use.', { username: 'This username is already in use.' });
  const now = nowIso();
  const info = getDb()
    .prepare(
      `INSERT INTO users (username, full_name, password_hash, role, active, created_at, updated_at, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      username,
      fullName,
      hashPassword(payload.password),
      role,
      payload.active === false || payload.active === 0 ? 0 : 1,
      now,
      now,
      actor.id,
      actor.id,
    );
  const id = Number(info.lastInsertRowid);
  recordAudit({ actor, entity: 'users', recordId: id, action: 'create', after: { username, full_name: fullName, role } });
  return getUser(id);
}

export function updateUser(id, payload, actor) {
  const existing = getDb().prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
  if (!existing) throw notFound('User not found');
  const fullName = String(payload.full_name ?? existing.full_name).trim();
  if (!fullName) throw unprocessable('Full name is required.', { full_name: 'Full name is required.' });
  const role = String(payload.role ?? existing.role);
  if (!ROLES.includes(role)) throw unprocessable('Select a valid role.', { role: 'Select a valid role.' });
  const active = payload.active === undefined ? existing.active : payload.active ? 1 : 0;
  if (Number(id) === actor.id && !active) throw unprocessable('You cannot deactivate your own account.');
  if (existing.role === 'admin' && (role !== 'admin' || !active)) assertAdminCount(existing.id);

  const fields = [];
  const args = [];
  const set = (col, val) => {
    fields.push(`${col} = ?`);
    args.push(val);
  };
  set('full_name', fullName);
  set('role', role);
  set('active', active);
  set('updated_at', nowIso());
  set('updated_by', actor.id);
  if (payload.password) {
    const minLength = Number(getSetting('security.min_password_length')) || 8;
    const policyError = requireStrongPassword(payload.password, minLength);
    if (policyError) throw unprocessable(policyError, { password: policyError });
    set('password_hash', hashPassword(payload.password));
  }
  args.push(Number(id));
  getDb().prepare(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`).run(...args);
  if (!active || payload.password) getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(Number(id));
  recordAudit({
    actor,
    entity: 'users',
    recordId: Number(id),
    action: 'update',
    before: { full_name: existing.full_name, role: existing.role, active: existing.active },
    after: { full_name: fullName, role, active },
  });
  return getUser(id);
}

export function activeUserCount() {
  return getDb().prepare('SELECT COUNT(*) AS n FROM users WHERE active = 1').get().n;
}

export const _test = { checkRateLimit, clearFailures, EMAIL_RE };
