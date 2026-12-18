import { getDb } from '../db/database.js';

const ACTION_LABELS = {
  create: 'Created',
  update: 'Updated',
  archive: 'Archived',
  restore: 'Restored',
  login: 'Signed in',
  login_failed: 'Failed sign-in',
  logout: 'Signed out',
  finalize: 'Finalized',
  bulk_update: 'Bulk updated',
  backup: 'Backup created',
  stock_adjust: 'Stock adjusted',
  password: 'Password changed',
  balance_movement: 'Account movement',
  voucher_created: 'Voucher created',
  voucher_updated: 'Voucher updated',
  cancel: 'Cancelled',
  reversal: 'Ledger reversal',
  slip_generated: 'Slip generated',
  slip_regenerated: 'Slip regenerated',
  slip_exported: 'Slip exported',
  slip_shared: 'Slip shared',
  slip_share_failed: 'Slip share failed',
  slip_generation_failed: 'Slip generation failed',
  slip_cancelled: 'Slip cancelled',
  slip_revision: 'Slip revised',
};

export function actionLabel(action) {
  return ACTION_LABELS[action] || action;
}

const SENSITIVE_KEY = /(password|token|secret|hash)/i;

function clean(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(clean);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(k)) continue;
    out[k] = clean(v);
  }
  return out;
}

/** Append an immutable audit event. */
export async function recordAudit({
  actor = null,
  entity,
  recordId = null,
  action,
  before = null,
  after = null,
  reason = null,
  at = new Date().toISOString(),
}) {
  await getDb()
    .prepare(
      `INSERT INTO audit_events
         (actor_id, actor_name, at, entity, record_id, action, before_json, after_json, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      actor?.id ?? null,
      actor?.full_name || actor?.username || 'system',
      at,
      entity,
      recordId == null ? null : String(recordId),
      action,
      before == null ? null : JSON.stringify(clean(before)),
      after == null ? null : JSON.stringify(clean(after)),
      reason,
    );
}

export async function listAuditEvents(filters = {}) {
  const db = getDb();
  const where = [];
  const args = [];
  if (filters.entity) {
    where.push('entity = ?');
    args.push(filters.entity);
  }
  if (filters.action) {
    where.push('action = ?');
    args.push(filters.action);
  }
  if (filters.actor_id) {
    where.push('actor_id = ?');
    args.push(Number(filters.actor_id));
  }
  if (filters.from) {
    where.push('at >= ?');
    args.push(`${filters.from}T00:00:00.000Z`);
  }
  if (filters.to) {
    where.push('at <= ?');
    args.push(`${filters.to}T23:59:59.999Z`);
  }
  if (filters.q) {
    where.push('(actor_name ILIKE ? OR entity ILIKE ? OR action ILIKE ? OR record_id ILIKE ?)');
    const q = `%${String(filters.q).replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    args.push(q, q, q, q);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const page = Math.max(1, Number(filters.page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(filters.pageSize) || 50));
  const columns = filters.includePayloads
    ? '*'
    : 'id, actor_id, actor_name, at, entity, record_id, action, reason';
  const [totalRow, rows] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n FROM audit_events ${whereSql}`).get(...args),
    db
      .prepare(
        `SELECT ${columns} FROM audit_events ${whereSql}
         ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`,
      )
      .all(...args, pageSize, (page - 1) * pageSize),
  ]);
  const total = totalRow.n;
  return { rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}
