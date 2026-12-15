import { getDb, nowIso, todayIso, tx } from '../db/database.js';
import { insertStockMovement } from './masterService.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, notFound, unprocessable } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor, toMinor } from '../core/money.js';

function assertStockRead(user) {
  if (!hasPermission(user, 'stock.read')) throw forbidden('You do not have permission to view stock audits.');
}
function assertStockCreate(user) {
  if (!hasPermission(user, 'stock.create')) throw forbidden('You do not have permission to start stock audits.');
}
function assertStockFinalize(user) {
  if (!hasPermission(user, 'stock.finalize')) throw forbidden('You do not have permission to finalize stock audits.');
}

async function nextAuditCode(db) {
  const prefix = `SA-${todayIso().replace(/-/g, '')}-`;
  const row = await db
    .prepare("SELECT code FROM stock_audits WHERE code LIKE ? ORDER BY code DESC LIMIT 1")
    .get(`${prefix}%`);
  const n = row ? Number(row.code.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(4, '0')}`;
}

export async function listAudits(user) {
  assertStockRead(user);
  const db = getDb();
  const rows = await db
    .prepare(
      `SELECT a.*, u.full_name AS created_by_name, f.full_name AS finalized_by_name,
         (SELECT COUNT(*) FROM stock_audit_lines l WHERE l.audit_id = a.id) AS line_count,
         (SELECT COUNT(*) FROM stock_audit_lines l WHERE l.audit_id = a.id AND l.counted_qty IS NOT NULL) AS counted_count,
         (SELECT COUNT(*) FROM stock_audit_lines l WHERE l.audit_id = a.id AND l.variance > 0) AS positive_count,
         (SELECT COUNT(*) FROM stock_audit_lines l WHERE l.audit_id = a.id AND l.variance < 0) AS negative_count
       FROM stock_audits a
       LEFT JOIN users u ON u.id = a.created_by
       LEFT JOIN users f ON f.id = a.finalized_by
       ORDER BY a.created_at DESC, a.id DESC`,
    )
    .all();
  return rows;
}

export async function createAudit(payload, user) {
  assertStockCreate(user);
  const db = getDb();
  const scope = ['all', 'category', 'selected'].includes(payload.scope) ? payload.scope : 'all';
  let items;
  if (scope === 'category') {
    const categoryId = Number(payload.category_id);
    if (!categoryId) throw unprocessable('Select a category for this audit.', { category_id: 'Select a category.' });
    items = await db.prepare('SELECT id, stock_qty FROM items WHERE active = 1 AND category_id = ? ORDER BY id').all(categoryId);
  } else if (scope === 'selected') {
    const ids = Array.isArray(payload.item_ids) ? payload.item_ids.map(Number).filter(Boolean) : [];
    if (!ids.length) throw unprocessable('Select at least one item.', { item_ids: 'Select at least one item.' });
    const placeholders = ids.map(() => '?').join(',');
    items = await db.prepare(`SELECT id, stock_qty FROM items WHERE active = 1 AND id IN (${placeholders})`).all(...ids);
  } else {
    items = await db.prepare('SELECT id, stock_qty FROM items WHERE active = 1 ORDER BY id').all();
  }
  if (!items.length) throw unprocessable('There are no active items to audit.');

  const note = String(payload.note || '').trim() || null;
  const createdAt = nowIso();
  const id = await tx(async () => {
    const code = await nextAuditCode(db);
    const inserted = await db
      .prepare('INSERT INTO stock_audits (code, status, scope, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id')
      .get(code, 'draft', scope, note, user.id, createdAt);
    const auditId = Number(inserted.id);
    for (const item of items) {
      await db.prepare(
        'INSERT INTO stock_audit_lines (audit_id, item_id, system_qty, counted_qty, variance) VALUES (?, ?, ?, NULL, NULL)',
      ).run(auditId, item.id, item.stock_qty);
    }
    await recordAudit({
      actor: user,
      entity: 'stock_audits',
      recordId: auditId,
      action: 'create',
      after: { code, scope, item_count: items.length },
    });
    return auditId;
  });
  return getAudit(id, user);
}

export async function getAudit(id, user, params = {}) {
  assertStockRead(user);
  const db = getDb();
  const audit = await db
    .prepare(
      `SELECT a.*, u.full_name AS created_by_name, f.full_name AS finalized_by_name
       FROM stock_audits a LEFT JOIN users u ON u.id = a.created_by
       LEFT JOIN users f ON f.id = a.finalized_by WHERE a.id = ?`,
    )
    .get(Number(id));
  if (!audit) throw notFound('Stock audit not found');

  const summary = await db
    .prepare(
      `SELECT COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN counted_qty IS NOT NULL THEN 1 ELSE 0 END), 0) AS counted,
         COALESCE(SUM(CASE WHEN variance > 0 THEN 1 ELSE 0 END), 0) AS positive,
         COALESCE(SUM(CASE WHEN variance < 0 THEN 1 ELSE 0 END), 0) AS negative,
         COALESCE(SUM(CASE WHEN counted_qty IS NOT NULL AND variance = 0 THEN 1 ELSE 0 END), 0) AS no_variance,
         COALESCE(SUM(CASE WHEN variance > 0 THEN variance ELSE 0 END), 0) AS positive_qty,
         COALESCE(SUM(CASE WHEN variance < 0 THEN variance ELSE 0 END), 0) AS negative_qty
       FROM stock_audit_lines WHERE audit_id = ?`,
    )
    .get(audit.id);

  const where = ['l.audit_id = ?'];
  const args = [audit.id];
  const q = String(params.q || '').trim();
  if (q) {
    where.push('(i.title LIKE ? OR i.manual_code LIKE ? OR i.barcode LIKE ?)');
    const like = `%${q}%`;
    args.push(like, like, like);
  }
  if (params.needs_count === '1') where.push('l.counted_qty IS NULL');
  if (params.variance === 'positive') where.push('l.variance > 0');
  if (params.variance === 'negative') where.push('l.variance < 0');
  const whereSql = where.join(' AND ');
  const pageSize = Math.min(200, Math.max(10, Number(params.pageSize) || 50));
  const total = (await db
    .prepare(`SELECT COUNT(*) AS n FROM stock_audit_lines l JOIN items i ON i.id = l.item_id WHERE ${whereSql}`)
    .get(...args)).n;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number(params.page) || 1));
  const lines = (await db
    .prepare(
      `SELECT l.*, i.title AS item_title, i.manual_code, i.barcode
       FROM stock_audit_lines l JOIN items i ON i.id = l.item_id
       WHERE ${whereSql} ORDER BY lower(i.title) LIMIT ? OFFSET ?`,
    )
    .all(...args, pageSize, (page - 1) * pageSize))
    .map((line) => ({
      ...line,
      system_qty: fromMinor(line.system_qty, 'qty'),
      counted_qty: line.counted_qty === null ? null : fromMinor(line.counted_qty, 'qty'),
      variance: line.variance === null ? null : fromMinor(line.variance, 'qty'),
    }));

  return {
    audit,
    summary: {
      ...summary,
      positive_qty: fromMinor(summary.positive_qty, 'qty'),
      negative_qty: fromMinor(summary.negative_qty, 'qty'),
    },
    lines,
    total,
    page,
    pageSize,
    pages,
  };
}

export async function saveCounts(auditId, counts, user) {
  assertStockCreate(user);
  const db = getDb();
  const audit = await db.prepare('SELECT * FROM stock_audits WHERE id = ?').get(Number(auditId));
  if (!audit) throw notFound('Stock audit not found');
  if (audit.status !== 'draft') throw unprocessable('A finalized audit cannot be edited.');
  if (!Array.isArray(counts) || !counts.length) throw unprocessable('No counts were supplied.');

  await tx(async () => {
    for (const entry of counts) {
      const line = await db.prepare('SELECT * FROM stock_audit_lines WHERE id = ? AND audit_id = ?').get(Number(entry.line_id), Number(auditId));
      if (!line) continue;
      const counted = toMinor(entry.counted_qty, 'qty');
      if (!Number.isFinite(counted)) {
        throw unprocessable('Counted quantity must be a number.');
      }
      if (counted < 0) throw unprocessable('Counted quantity cannot be negative.');
      await db.prepare(
        'UPDATE stock_audit_lines SET counted_qty = ?, variance = ? WHERE id = ? AND audit_id = ?',
      ).run(counted, counted - line.system_qty, line.id, Number(auditId));
    }
  });
  return getAudit(auditId, user);
}

export async function finalizeAudit(auditId, payload, user) {
  assertStockFinalize(user);
  const db = getDb();
  const audit = await db.prepare('SELECT * FROM stock_audits WHERE id = ?').get(Number(auditId));
  if (!audit) throw notFound('Stock audit not found');
  if (audit.status !== 'draft') throw unprocessable('This audit is already finalized.');

  const lines = await db
    .prepare('SELECT * FROM stock_audit_lines WHERE audit_id = ? ORDER BY id')
    .all(audit.id);
  const uncounted = lines.filter((l) => l.counted_qty === null).length;
  if (uncounted && !payload.uncounted_as_system) {
    throw unprocessable(
      `${uncounted} line(s) still need a physical count. Confirm using system quantities for uncounted items or enter the counts.`,
      { uncounted: 'Count the remaining items or confirm using system quantities.' },
    );
  }

  const note = String(payload.note || audit.note || '').trim() || null;
  const at = nowIso();
  await tx(async () => {
    let adjusted = 0;
    for (const line of lines) {
      const counted = line.counted_qty === null ? line.system_qty : line.counted_qty;
      const current = (await db.prepare('SELECT stock_qty FROM items WHERE id = ?').get(line.item_id)).stock_qty;
      if (counted !== current) {
        const movementId = await insertStockMovement({
          itemId: line.item_id,
          qtyChange: counted - current,
          source: 'audit',
          sourceRef: audit.code,
          reason: note || 'Stock audit adjustment',
          userId: user.id,
          at,
        });
        await db.prepare(
          'UPDATE stock_audit_lines SET adjustment_movement_id = ?, counted_qty = ?, variance = ? WHERE id = ?',
        ).run(movementId, counted, counted - line.system_qty, line.id);
        adjusted += 1;
      } else if (line.counted_qty === null) {
        await db.prepare('UPDATE stock_audit_lines SET counted_qty = ?, variance = 0 WHERE id = ?').run(
          counted,
          line.id,
        );
      }
    }
    await db.prepare("UPDATE stock_audits SET status = 'finalized', finalized_by = ?, finalized_at = ? WHERE id = ?").run(
      user.id,
      at,
      audit.id,
    );
    await recordAudit({
      actor: user,
      entity: 'stock_audits',
      recordId: audit.id,
      action: 'finalize',
      before: { status: 'draft' },
      after: { status: 'finalized', adjusted_lines: adjusted },
      reason: note,
    });
  });
  return getAudit(audit.id, user);
}

export async function demandSummary() {
  return (await getDb()
    .prepare('SELECT COUNT(*) AS n FROM items WHERE active = 1 AND min_qty > 0 AND stock_qty <= min_qty')
    .get()).n;
}
