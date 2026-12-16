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

export async function login(username, password, req) {
  const key = rateKey(req, username);
  checkRateLimit(key);
  const db = getDb();
  const user = await db.prepare('SELECT * FROM users WHERE lower(username) = lower(?)').get(String(username || '').trim());
  if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
    recordFailure(key);
    await recordAudit({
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
  await db.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(sha256(token), user.id, now.toISOString(), now.toISOString(), expires.toISOString());
  await recordAudit({ actor: user, entity: 'users', recordId: user.id, action: 'login' });
  return { token, user: serializeUser(user) };
}

// Short-lived in-process cache for session lookups. Every request used to run
// a session JOIN plus a last_seen_at UPDATE; caching removes both from the
// common path while explicit invalidation keeps logout, password changes and
// backup restores immediate.
const SESSION_CACHE_TTL_MS = 30_000;
const LAST_SEEN_WRITE_MS = 60_000;
const sessionCache = new Map();

export async function logout(token) {
  if (!token) return;
  const tokenHash = sha256(token);
  sessionCache.delete(tokenHash);
  await getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

function invalidateUserSessionCache(userId) {
  const target = Number(userId);
  for (const [hash, entry] of sessionCache) {
    if (Number(entry.row.id) === target) sessionCache.delete(hash);
  }
}

export function clearSessionCache(userId = null) {
  if (userId === null || userId === undefined) sessionCache.clear();
  else invalidateUserSessionCache(userId);
}

function sweepSessionCache(now) {
  if (sessionCache.size < 500) return;
  for (const [hash, entry] of sessionCache) {
    if (now - entry.cachedAt > SESSION_CACHE_TTL_MS) sessionCache.delete(hash);
  }
}

export async function userForToken(token) {
  if (!token) return null;
  const tokenHash = sha256(token);
  const now = Date.now();
  const cached = sessionCache.get(tokenHash);
  let entry = cached && now - cached.cachedAt <= SESSION_CACHE_TTL_MS ? cached : null;
  if (!entry) {
    if (cached) sessionCache.delete(tokenHash);
    const db = getDb();
    const row = await db
      .prepare(
        `SELECT s.id AS session_id, s.last_seen_at, s.expires_at, u.*
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`,
      )
      .get(tokenHash);
    if (!row) return null;
    const dbLastSeenMs = new Date(row.last_seen_at).getTime() || now;
    entry = {
      row,
      lastSeenMs: now,
      lastWriteMs: dbLastSeenMs,
      cachedAt: now,
    };
  }
  const db = getDb();
  if (!entry.row.active || new Date(entry.row.expires_at).getTime() < now) {
    sessionCache.delete(tokenHash);
    await db.prepare('DELETE FROM sessions WHERE id = ?').run(entry.row.session_id);
    return null;
  }
  const idleMinutes = Number(getSetting('security.idle_minutes')) || 30;
  if (now - entry.lastSeenMs > idleMinutes * 60 * 1000) {
    sessionCache.delete(tokenHash);
    await db.prepare('DELETE FROM sessions WHERE id = ?').run(entry.row.session_id);
    return null;
  }
  entry.lastSeenMs = now;
  if (now - entry.lastWriteMs >= LAST_SEEN_WRITE_MS) {
    entry.lastWriteMs = now;
    await db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(new Date(now).toISOString(), entry.row.session_id);
  }
  if (!sessionCache.has(tokenHash)) {
    sweepSessionCache(now);
    sessionCache.set(tokenHash, entry);
  }
  return entry.row;
}

export async function changeOwnPassword(user, currentPassword, newPassword, confirmPassword) {
  if (String(newPassword) !== String(confirmPassword)) {
    throw unprocessable('The new passwords do not match.', { confirm_password: 'Passwords do not match.' });
  }
  const db = getDb();
  const row = await db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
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
  await db.prepare('UPDATE users SET password_hash = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(
    hashPassword(newPassword),
    now,
    user.id,
    user.id,
  );
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  clearSessionCache(user.id);
  await recordAudit({ actor: user, entity: 'users', recordId: user.id, action: 'password' });
  return { ok: true };
}

export async function listUsers() {
  return (await getDb()
    .prepare('SELECT id, username, full_name, role, active, created_at, updated_at FROM users ORDER BY lower(full_name)')
    .all())
    .map((u) => ({ ...u, active: Boolean(u.active) }));
}

export async function getUser(id) {
  const row = await getDb()
    .prepare('SELECT id, username, full_name, role, active, created_at, updated_at FROM users WHERE id = ?')
    .get(Number(id));
  if (!row) throw notFound('User not found');
  return { ...row, active: Boolean(row.active) };
}

async function assertAdminCount(exceptId = 0) {
  const row = await getDb()
    .prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id <> ?")
    .get(Number(exceptId));
  if (!row.n) throw unprocessable('At least one active administrator must remain.');
}

export async function createUser(payload, actor) {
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
  const existing = await getDb().prepare('SELECT id FROM users WHERE lower(username) = lower(?)').get(username);
  if (existing) throw conflict('Username is already in use.', { username: 'This username is already in use.' });
  const now = nowIso();
  const inserted = await getDb()
    .prepare(
      `INSERT INTO users (username, full_name, password_hash, role, active, created_at, updated_at, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .get(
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
  const id = Number(inserted.id);
  await recordAudit({ actor, entity: 'users', recordId: id, action: 'create', after: { username, full_name: fullName, role } });
  return getUser(id);
}

export async function updateUser(id, payload, actor) {
  const existing = await getDb().prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
  if (!existing) throw notFound('User not found');
  const fullName = String(payload.full_name ?? existing.full_name).trim();
  if (!fullName) throw unprocessable('Full name is required.', { full_name: 'Full name is required.' });
  const role = String(payload.role ?? existing.role);
  if (!ROLES.includes(role)) throw unprocessable('Select a valid role.', { role: 'Select a valid role.' });
  const active = payload.active === undefined ? existing.active : payload.active ? 1 : 0;
  if (Number(id) === actor.id && !active) throw unprocessable('You cannot deactivate your own account.');
  if (existing.role === 'admin' && (role !== 'admin' || !active)) await assertAdminCount(existing.id);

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
  await getDb().prepare(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`).run(...args);
  if (!active || payload.password) await getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(Number(id));
  clearSessionCache(Number(id));
  await recordAudit({
    actor,
    entity: 'users',
    recordId: Number(id),
    action: 'update',
    before: { full_name: existing.full_name, role: existing.role, active: existing.active },
    after: { full_name: fullName, role, active },
  });
  return getUser(id);
}

export async function activeUserCount() {
  return (await getDb().prepare('SELECT COUNT(*) AS n FROM users WHERE active = 1').get()).n;
}

export const _test = { checkRateLimit, clearFailures, EMAIL_RE };
