import express from 'express';
import {
  resourceOrThrow,
  assertRead,
  assertWrite,
  queryPage,
  getRecord,
  createRecord,
  updateRecord,
  archiveRecord,
  restoreRecord,
  exportRows,
  demandList,
  buildFilters,
  getItemHistory,
  insertStockMovement,
  rawRecord,
  decorateRow,
} from '../services/masterService.js';
import { getResource } from '../meta/resources.js';
import { buildCsv, buildPdf, exportFilename } from '../services/exportService.js';
import { getAccount, addMovement } from '../services/accountService.js';
import { hasPermission } from '../core/permissions.js';
import { getDb, nowIso, tx } from '../db/database.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, unprocessable } from '../core/errors.js';
import { toMinor, fromMinor } from '../core/money.js';
import { lookupPersonByMobile } from '../services/personCodeService.js';
import { resolveLanguage, t as tr } from '../i18n/index.js';

const router = express.Router();

/* ----------------------------------------------------------- person lookup */

router.get('/people/lookup', async (req, res, next) => {
  try {
    if (!hasPermission(req.user, 'masters.read')) {
      throw forbidden('You do not have permission to look up person records.');
    }
    const mobile = String(req.query.mobile || '').trim();
    if (!mobile) return res.json({ match: null });
    res.json({ match: await lookupPersonByMobile(mobile) });
  } catch (error) {
    next(error);
  }
});

/* ----------------------------------------------------------- chart of accounts tree */

router.get('/accounts/tree', async (req, res, next) => {
  try {
    if (!hasPermission(req.user, 'accounts.read')) {
      throw forbidden('You do not have permission to view the Chart of Accounts.');
    }
    const db = getDb();
    const includeArchived =
      req.query.include_archived === '1' || req.query.include_archived === 'true';
    const rows = await db
      .prepare(
        `SELECT a.*,
                COALESCE((SELECT COUNT(*) FROM account_movements m WHERE m.account_id = a.id), 0) AS ledger_entry_count,
                COALESCE((SELECT COUNT(*) FROM expense_account_mappings em WHERE em.account_id = a.id AND em.active = 1), 0) AS mapping_count
         FROM accounts a
         ${includeArchived ? '' : 'WHERE a.active = 1'}
         ORDER BY lower(trim(COALESCE(a.code, ''))), lower(a.title), a.id`,
      )
      .all();
    const nodes = rows.map((row) => ({
      ...row,
      active: Boolean(row.active),
      is_expense: Boolean(row.is_expense),
      is_shareholder: Boolean(row.is_shareholder),
      opening_balance: fromMinor(row.opening_balance, 'money'),
      children: [],
    }));
    const byId = new Map(nodes.map((n) => [Number(n.id), n]));
    const tree = [];
    for (const node of nodes) {
      if (node.parent_id && byId.has(Number(node.parent_id))) {
        byId.get(Number(node.parent_id)).children.push(node);
      } else {
        tree.push(node);
      }
    }
    const classifications = ['Asset', 'Income', 'Expense', 'Liability', 'Equity', 'Shareholder'];
    const grouped = Object.fromEntries(classifications.map((c) => [c, []]));
    for (const node of tree) {
      const key = grouped[node.classification] ? node.classification : 'Equity';
      grouped[key].push(node);
    }
    res.json({ tree, grouped, rows: nodes, total: nodes.length });
  } catch (error) {
    next(error);
  }
});

/* ------------------------------------------------------------------ items */

router.get('/items/demand', async (req, res, next) => {
  try {
    if (!hasPermission(req.user, 'masters.read')) throw forbidden('You do not have permission to view items.');
    const rows = await demandList(req.user);
    res.json({ rows, total: rows.length });
  } catch (error) {
    next(error);
  }
});

router.get('/items/lookup', async (req, res, next) => {
  try {
    if (!hasPermission(req.user, 'masters.read')) throw forbidden('You do not have permission to view items.');
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ rows: [] });
    const like = `%${q}%`;
    const rows = (await getDb()
      .prepare(
        `SELECT t.*, rc.title AS category_id_label, rb.title AS brand_id_label
         FROM items t
         LEFT JOIN categories rc ON rc.id = t.category_id
         LEFT JOIN brands rb ON rb.id = t.brand_id
         WHERE t.active = 1 AND (t.title LIKE ? OR t.manual_code LIKE ? OR t.barcode LIKE ?)
         ORDER BY lower(t.title) LIMIT 20`,
      )
      .all(like, like, like))
      .map((row) => decorateRow(getResource('items'), row, req.user));
    res.json({ rows });
  } catch (error) {
    next(error);
  }
});

router.get('/search-rate', async (req, res, next) => {
  try {
    const resource = resourceOrThrow('items');
    assertRead(resource, req.user);
    const q = String(req.query.q || '').trim();
    const like = `%${q}%`;
    const rows = (await getDb()
      .prepare(
        `SELECT t.*, rc.title AS category_id_label, rb.title AS brand_id_label
         FROM items t
         LEFT JOIN categories rc ON rc.id = t.category_id
         LEFT JOIN brands rb ON rb.id = t.brand_id
         WHERE t.active = 1 ${q ? 'AND (t.title LIKE ? OR t.manual_code LIKE ? OR t.barcode LIKE ?)' : ''}
         ORDER BY lower(t.title) LIMIT 50`,
      )
      .all(...(q ? [like, like, like] : [])))
      .map((row) => {
        const item = decorateRow(resource, row, req.user);
        if (row.purchase_price > 0) {
          item.margin = fromMinor(row.sale_price - row.purchase_price, 'money');
          item.margin_percent = Number(
            (((row.sale_price - row.purchase_price) / row.purchase_price) * 100).toFixed(2),
          );
        } else {
          item.margin = null;
          item.margin_percent = null;
        }
        return item;
      });
    res.json({ rows, total: rows.length });
  } catch (error) {
    next(error);
  }
});

router.post('/items/:id/stock-adjust', async (req, res, next) => {
  try {
    if (!hasPermission(req.user, 'stock.create') && !hasPermission(req.user, 'masters.write')) {
      throw forbidden('You do not have permission to adjust stock.');
    }
    const item = await rawRecord(resourceOrThrow('items'), req.params.id);
    const qtyChange = toMinor(req.body?.qty_change, 'qty');
    if (!Number.isFinite(qtyChange) || qtyChange === 0) {
      throw unprocessable('Enter a non-zero quantity change.', { qty_change: 'Enter a non-zero quantity.' });
    }
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) {
      throw unprocessable('A reason is required for a stock adjustment.', {
        reason: 'Enter a reason of at least 3 characters.',
      });
    }
    const at = nowIso();
    let movementId;
    await tx(async () => {
      movementId = await insertStockMovement({
        itemId: item.id,
        qtyChange,
        source: 'adjustment',
        reason,
        userId: req.user.id,
        at,
      });
      await recordAudit({
        actor: req.user,
        entity: 'items',
        recordId: item.id,
        action: 'stock_adjust',
        before: { stock_qty: fromMinor(item.stock_qty, 'qty') },
        after: { stock_qty: fromMinor(item.stock_qty + qtyChange, 'qty') },
        reason,
      });
    });
    res.status(201).json({
      item: await getRecord(resourceOrThrow('items'), item.id, req.user),
      movement_id: movementId,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/items/:id/history', async (req, res, next) => {
  try {
    const resource = resourceOrThrow('items');
    assertRead(resource, req.user);
    await rawRecord(resource, req.params.id);
    res.json(await getItemHistory(Number(req.params.id), req.user));
  } catch (error) {
    next(error);
  }
});

/* -------------------------------------------------------------- customers */

router.post('/customers/bulk-location/preview', async (req, res, next) => {
  try {
    const resource = resourceOrThrow('customers');
    assertWrite(resource, req.user);
    const params = { ...(req.body?.filters || {}) };
    const { where, args } = buildFilters(resource, params);
    const whereSql = where.length ? where.join(' AND ') : '1=1';
    const n = (await getDb().prepare(`SELECT COUNT(*) AS n FROM customers t WHERE ${whereSql}`).get(...args)).n;
    res.json({ count: n });
  } catch (error) {
    next(error);
  }
});

router.post('/customers/bulk-location', async (req, res, next) => {
  try {
    const resource = resourceOrThrow('customers');
    assertWrite(resource, req.user);
    if (req.body?.confirm !== true) {
      throw unprocessable('Confirmation is required before applying a bulk update.');
    }
    const sectorId = req.body?.sector_id ? Number(req.body.sector_id) : null;
    const areaId = req.body?.area_id ? Number(req.body.area_id) : null;
    if (!sectorId && !areaId) {
      throw unprocessable('Select a sector and/or area to apply.', {
        area_id: 'Select a sector or area.',
      });
    }
    const db = getDb();
    for (const [id, kind] of [
      [sectorId, 'sector'],
      [areaId, 'area'],
    ]) {
      if (id) {
        const loc = await db.prepare('SELECT id, kind FROM locations WHERE id = ?').get(id);
        if (!loc || loc.kind !== kind) throw unprocessable(`Select a valid ${kind}.`);
      }
    }

    const params = { ...(req.body?.filters || {}) };
    const { where, args } = buildFilters(resource, params);
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Boolean) : [];
    if (ids.length) {
      where.push(`t.id IN (${ids.map(() => '?').join(',')})`);
      args.push(...ids);
    } else if (!where.some((clause) => !clause.includes('t.active'))) {
      if (req.body?.all !== true) {
        throw unprocessable('Select filters or explicitly confirm updating all customers.');
      }
    }
    const whereSql = where.length ? where.join(' AND ') : '1=1';
    const matched = await db
      .prepare(`SELECT t.id, t.sector_id, t.area_id FROM customers t WHERE ${whereSql}`)
      .all(...args);
    if (!matched.length) return res.json({ updated: 0, message: 'No customers matched the selected filters.' });

    await tx(async () => {
      const at = nowIso();
      for (const customer of matched) {
        const before = { sector_id: customer.sector_id, area_id: customer.area_id };
        const after = {
          sector_id: sectorId || customer.sector_id,
          area_id: areaId || customer.area_id,
        };
        await db.prepare('UPDATE customers SET sector_id = ?, area_id = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(
          after.sector_id,
          after.area_id,
          at,
          req.user.id,
          customer.id,
        );
        await recordAudit({
          actor: req.user,
          entity: 'customers',
          recordId: customer.id,
          action: 'bulk_update',
          before,
          after,
          reason: 'Bulk Update Area/Sector',
        });
      }
      await recordAudit({
        actor: req.user,
        entity: 'customers',
        recordId: 'bulk',
        action: 'bulk_update',
        after: { count: matched.length, sector_id: sectorId, area_id: areaId },
        reason: 'Bulk Update Area/Sector summary',
      });
    });
    res.json({ updated: matched.length });
  } catch (error) {
    next(error);
  }
});

/* --------------------------------------------------------------- accounts */

router.get('/accounts/:id/ledger', async (req, res, next) => {
  try {
    res.json(await getAccount(req.params.id, req.user, req.query));
  } catch (error) {
    next(error);
  }
});

router.post('/accounts/:id/movements', async (req, res, next) => {
  try {
    res.status(201).json(await addMovement(req.params.id, req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

/* ---------------------------------------------------------------- exports */

router.get('/:key/export', async (req, res, next) => {
  try {
    const resource = resourceOrThrow(req.params.key);
    assertRead(resource, req.user);
    const format = String(req.query.format || 'csv').toLowerCase();
    if (!['csv', 'pdf'].includes(format)) {
      throw unprocessable('Export format must be csv or pdf.');
    }
    const rows = await exportRows(resource, req.query, req.user);
    const filename = exportFilename(resource, format);
    const lang = resolveLanguage(req);
    res.setHeader('X-Export-Count', String(rows.length));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    if (format === 'csv') {
      res.type('text/csv; charset=utf-8');
      res.send(buildCsv(resource, rows, req.user, lang));
    } else {
      const { lang: _lang, locale: _locale, format: _format, ...filterParams } = req.query;
      const pdf = await buildPdf(resource, rows, req.user, {
        lang,
        subtitle: tr(lang, 'filtersSubtitle', {
          filters: JSON.stringify(filterParams),
          count: rows.length,
        }),
      });
      res.type('application/pdf');
      res.send(pdf);
    }
  } catch (error) {
    next(error);
  }
});

/* ------------------------------------------------------------------- CRUD */

router.get('/:key', async (req, res, next) => {
  try {
    const resource = resourceOrThrow(req.params.key);
    assertRead(resource, req.user);
    res.json(await queryPage(resource, req.query, req.user));
  } catch (error) {
    next(error);
  }
});

router.post('/:key', async (req, res, next) => {
  try {
    const resource = resourceOrThrow(req.params.key);
    const record = await createRecord(resource, req.body || {}, req.user);
    res.status(201).json(record);
  } catch (error) {
    next(error);
  }
});

router.get('/:key/:id', async (req, res, next) => {
  try {
    const resource = resourceOrThrow(req.params.key);
    assertRead(resource, req.user);
    res.json(await getRecord(resource, req.params.id, req.user));
  } catch (error) {
    next(error);
  }
});

router.put('/:key/:id', async (req, res, next) => {
  try {
    const resource = resourceOrThrow(req.params.key);
    res.json(await updateRecord(resource, req.params.id, req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

router.delete('/:key/:id', async (req, res, next) => {
  try {
    const resource = resourceOrThrow(req.params.key);
    res.json(await archiveRecord(resource, req.params.id, req.user));
  } catch (error) {
    next(error);
  }
});

router.post('/:key/:id/restore', async (req, res, next) => {
  try {
    const resource = resourceOrThrow(req.params.key);
    res.json(await restoreRecord(resource, req.params.id, req.user));
  } catch (error) {
    next(error);
  }
});

export default router;
