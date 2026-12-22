import express from 'express';
import { requirePermission } from '../middleware/auth.js';
import { listAuditEvents, actionLabel } from '../core/audit.js';
import { getDb } from '../db/database.js';
import { notFound } from '../core/errors.js';
import { resolveLanguage, t as tr } from '../i18n/index.js';

const router = express.Router();

function parseEvent(row) {
  let before = null;
  let after = null;
  try {
    before = row.before_json ? JSON.parse(row.before_json) : null;
  } catch {
    before = row.before_json;
  }
  try {
    after = row.after_json ? JSON.parse(row.after_json) : null;
  } catch {
    after = row.after_json;
  }
  const hasPayload = row.before_json !== undefined || row.after_json !== undefined;
  return {
    ...row,
    ...(hasPayload ? { before, after } : {}),
    action_label: actionLabel(row.action),
  };
}

router.get('/', requirePermission('audit.read'), async (req, res, next) => {
  try {
    const result = await listAuditEvents(req.query);
    const db = getDb();
    const [entities, actions, actors] = await Promise.all([
      db.prepare('SELECT DISTINCT entity FROM audit_events ORDER BY entity').all(),
      db.prepare('SELECT DISTINCT action FROM audit_events ORDER BY action').all(),
      db.prepare('SELECT DISTINCT actor_id, actor_name FROM audit_events WHERE actor_id IS NOT NULL ORDER BY actor_name').all(),
    ]);
    res.json({
      ...result,
      rows: result.rows.map(parseEvent),
      facets: {
        entities: entities.map((r) => r.entity),
        actions: actions.map((r) => r.action),
        actors,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/export', requirePermission('audit.read'), async (req, res, next) => {
  try {
    const collected = [];
    let page = 1;
    let total = 0;
    do {
      const result = await listAuditEvents({ ...req.query, page, pageSize: 200, includePayloads: true });
      total = result.total;
      collected.push(...result.rows);
      page += 1;
    } while (collected.length < total && page <= 500);
    const rows = collected.map(parseEvent);
    const lang = resolveLanguage(req);
    const header = ['auditDate', 'auditActor', 'auditEntity', 'auditRecord', 'auditAction', 'auditReason', 'auditBefore', 'auditAfter'].map(
      (key) => tr(lang, key),
    );
    const escape = (value) => {
      let text = String(value ?? '');
      if (/^[=+@\t\r]/.test(text) || (/^-/.test(text) && !/^-?\d+(\.\d+)?$/.test(text))) text = `'${text}`;
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const lines = [header.join(',')];
    for (const row of rows) {
      lines.push(
        [
          row.at,
          row.actor_name,
          row.entity,
          row.record_id,
          row.action,
          row.reason,
          row.before ? JSON.stringify(row.before) : '',
          row.after ? JSON.stringify(row.after) : '',
        ]
          .map(escape)
          .join(','),
      );
    }
    res.setHeader('Content-Disposition', 'attachment; filename="audit-trail.csv"');
    res.type('text/csv; charset=utf-8');
    res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
  } catch (error) {
    next(error);
  }
});

router.get('/:id', requirePermission('audit.read'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw notFound('Audit event not found');
    const row = await getDb().prepare('SELECT * FROM audit_events WHERE id = ?').get(id);
    if (!row) throw notFound('Audit event not found');
    res.json(parseEvent(row));
  } catch (error) {
    next(error);
  }
});

export default router;
