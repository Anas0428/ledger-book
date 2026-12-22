import { getDb, nowIso, todayIso, tx } from '../db/database.js';
import { getResource, visibleFields, writableFields } from '../meta/resources.js';
import { validateField, isBlank, isFieldVisible } from '../core/validation.js';
import { cityMetadata } from '../meta/pakistanCities.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, notFound, unprocessable, conflict } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor } from '../core/money.js';
import { accountOpeningMovement, adjustOpeningBalance } from './accountService.js';
import { invalidateMetaCache } from '../core/cache.js';
import { attachPersonRolesToRows, preparePersonCode } from './personCodeService.js';

// Identifier fields should not use fuzzy trigram matching; partial ILIKE still applies.
const EXACT_SEARCH_FIELDS = new Set(['manual_code', 'barcode', 'mobile', 'mobile2', 'telephone', 'email', 'cnic', 'ntn']);

const columnCache = new Map();
const NUMERIC_TYPES = new Set(['money', 'qty', 'percent']);

export async function tableColumns(table) {
  if (columnCache.has(table)) return columnCache.get(table);
  const rows = await getDb()
    .prepare(
      `SELECT column_name AS name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = ?`,
    )
    .all(table);
  const cols = new Set(rows.map((c) => c.name));
  columnCache.set(table, cols);
  return cols;
}

export function resourceOrThrow(key) {
  const resource = getResource(key);
  if (!resource) throw notFound('Unknown resource');
  return resource;
}

export function assertRead(resource, user) {
  if (!hasPermission(user, resource.permission.read)) {
    throw forbidden(`You do not have permission to view ${resource.title}.`);
  }
}

export function assertWrite(resource, user) {
  if (!hasPermission(user, resource.permission.write)) {
    throw forbidden(`You do not have permission to change ${resource.title}.`);
  }
}

export function fieldMap(resource) {
  return new Map(resource.fields.map((f) => [f.name, f]));
}

function displayName(row) {
  if (row.account_title && String(row.account_title).trim()) return String(row.account_title).trim();
  const name = [row.first_name, row.last_name].filter(Boolean).join(' ').trim();
  return name || row.title || row.name || '';
}

export function decorateRow(resource, row, user) {
  if (!row) return null;
  const out = { ...row };
  for (const field of resource.fields) {
    if (field.permission && !hasPermission(user, field.permission)) {
      delete out[field.name];
      continue;
    }
    const value = out[field.name];
    if (value === undefined || value === null) continue;
    if (NUMERIC_TYPES.has(field.type)) out[field.name] = fromMinor(value, field.type);
    else if (field.type === 'boolean') out[field.name] = Boolean(value);
  }
  if ('active' in out) out.active = Boolean(out.active);
  if (['customers', 'suppliers', 'employees'].includes(resource.table)) {
    out.display_name = displayName(row);
  }
  return out;
}

function refJoins(resource) {
  const seen = new Set();
  const joins = [];
  const labels = [];
  for (const field of resource.fields) {
    if (field.type !== 'ref' || !field.ref || seen.has(field.name)) continue;
    seen.add(field.name);
    const ref = resourceRef(field.ref);
    if (!ref) continue;
    const alias = `r_${field.name}`;
    joins.push(`LEFT JOIN ${ref.table} ${alias} ON ${alias}.id = t.${field.name}`);
    labels.push(`${alias}.${ref.column} AS ${field.name}_label`);
  }
  return { joins, labels };
}

import { REFS } from '../meta/resources.js';
function resourceRef(name) {
  return REFS[name] || null;
}

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (m) => `\\${m}`);
}

/** Build the shared WHERE clause used by list, export and bulk actions. */
export function buildFilters(resource, params = {}) {
  const where = [];
  const args = [];

  if (resource.baseFilter) where.push(`(${resource.baseFilter})`);

  const includeArchived =
    params.include_archived === '1' || params.include_archived === 'true' || params.include_archived === true;
  if (resource.archiveColumn && !includeArchived) {
    where.push(`t.${resource.archiveColumn} = 1`);
  }

  const q = String(params.q || '').trim();
  if (q && resource.searchFields?.length) {
    const like = `%${escapeLike(q)}%`;
    const clauses = [];
    const fuzzy = q.length >= 3;
    for (const col of resource.searchFields) {
      clauses.push(`t.${col} ILIKE ? ESCAPE '\\'`);
      args.push(like);
      if (fuzzy && !EXACT_SEARCH_FIELDS.has(col)) {
        clauses.push(`t.${col} % ?`);
        args.push(q);
      }
    }
    where.push(`(${clauses.join(' OR ')})`);
  }

  for (const filter of resource.filters || []) {
    const raw = params[filter.param];
    if (raw === undefined || raw === null || raw === '') continue;
    if (filter.type === 'hideZero') {
      if (raw === '1' || raw === 'true' || raw === true) where.push('t.stock_qty > 0');
      continue;
    }
    if (filter.type === 'ref' || filter.type === 'select') {
      const value = Number(raw);
      if (Number.isFinite(value)) {
        where.push(`t.${filter.column} = ?`);
        args.push(value);
      }
      continue;
    }
    if (filter.type === 'text') {
      where.push(`t.${filter.column} LIKE ? ESCAPE '\\'`);
      args.push(`%${escapeLike(raw)}%`);
      continue;
    }
    if (filter.type === 'boolean') {
      where.push(`t.${filter.column} = ?`);
      args.push(raw === '1' || raw === 'true' || raw === true ? 1 : 0);
    }
  }

  const from = params.from || params.date_from;
  const to = params.to || params.date_to;
  const dateColumn = resource.dateField || 'created_at';
  if (from) {
    where.push(`substr(t.${dateColumn}, 1, 10) >= ?`);
    args.push(String(from).slice(0, 10));
  }
  if (to) {
    where.push(`substr(t.${dateColumn}, 1, 10) <= ?`);
    args.push(String(to).slice(0, 10));
  }

  return { where, args };
}

function buildSelect(resource, { count = false } = {}) {
  const { joins, labels } = count ? { joins: [], labels: [] } : refJoins(resource);
  const select = count ? 'COUNT(*) AS n' : ['t.*', ...labels].join(', ');
  const sql = `SELECT ${select} FROM ${resource.table} t ${joins.join(' ')}`;
  return sql;
}

export async function queryPage(resource, params, user) {
  const db = getDb();
  const { where, args } = buildFilters(resource, params);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const pageSize = Math.min(200, Math.max(1, Number(params.pageSize || params.page_size) || resource.pageSize));
  const requestedPage = Math.max(1, Number(params.page) || 1);
  const sortable = resource.sortable || ['id'];
  const sort = sortable.includes(params.sort) ? params.sort : resource.defaultSort;
  const dir = String(params.dir || resource.defaultDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const rowsSql = `${buildSelect(resource)} ${whereSql} ORDER BY t.${sort} ${dir}, t.id ${dir} LIMIT ? OFFSET ?`;

  const [totalRow, initialRows] = await Promise.all([
    db.prepare(`${buildSelect(resource, { count: true })} ${whereSql}`).get(...args),
    db.prepare(rowsSql).all(...args, pageSize, (requestedPage - 1) * pageSize),
  ]);
  const total = totalRow.n;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, requestedPage);
  const rawRows = page === requestedPage
    ? initialRows
    : await db.prepare(rowsSql).all(...args, pageSize, (page - 1) * pageSize);
  const rows = await attachPersonRolesToRows(resource, rawRows.map((row) => decorateRow(resource, row, user)));

  return { rows, total, page, pageSize, pages, sort, dir: dir.toLowerCase() };
}

export async function getRecord(resource, id, user) {
  const { joins, labels } = refJoins(resource);
  const select = ['t.*', ...labels].join(', ');
  const row = await getDb()
    .prepare(`SELECT ${select} FROM ${resource.table} t ${joins.join(' ')} WHERE t.id = ?`)
    .get(Number(id));
  if (!row) throw notFound(`${resource.singular} not found`);
  const [record] = await attachPersonRolesToRows(resource, [decorateRow(resource, row, user)]);
  return record;
}

export async function rawRecord(resource, id) {
  const row = await getDb().prepare(`SELECT * FROM ${resource.table} WHERE id = ?`).get(Number(id));
  if (!row) throw notFound(`${resource.singular} not found`);
  return row;
}

export function validatePayload(resource, payload, { user, existing = null }) {
  const data = {};
  const extras = {};
  const errors = {};
  const state = {};
  if (existing) {
    for (const field of resource.fields) {
      if (Object.prototype.hasOwnProperty.call(existing, field.name)) state[field.name] = existing[field.name];
    }
  }

  for (const field of resource.fields) {
    if (field.readOnly) continue;
    if (existing && field.createOnly) continue;
    if (field.permission && !hasPermission(user, field.permission)) {
      const supplied = payload[field.name];
      if (!isBlank(supplied) || supplied === 0) {
        throw forbidden(`You do not have permission to set ${field.label}.`);
      }
      continue;
    }
    if (!isFieldVisible(field, state)) {
      if (existing && !field.virtual) {
        const cleared = ['boolean', 'money', 'qty', 'percent', 'number'].includes(field.type) ? 0 : null;
        data[field.name] = cleared;
        state[field.name] = cleared;
      }
      continue;
    }
    const provided = Object.prototype.hasOwnProperty.call(payload, field.name);
    if (!provided) {
      if (existing) continue;
      const fallback = field.serverDefault !== undefined ? field.serverDefault : field.default;
      if (fallback !== undefined) {
        const checked = validateField(field, fallback);
        if (checked.error) errors[field.name] = checked.error;
        else {
          data[field.name] = checked.value;
          state[field.name] = checked.value;
        }
        continue;
      }
      if (field.required) {
        const checked = validateField(field, null);
        if (checked.error) errors[field.name] = checked.error;
        continue;
      }
      if (field.type === 'boolean') {
        data[field.name] = 0;
        state[field.name] = 0;
      }
      continue;
    }
    let checked = validateField(field, payload[field.name]);
    if (
      checked.error &&
      field.type === 'select' &&
      existing &&
      !isBlank(existing[field.name]) &&
      String(existing[field.name]) === String(payload[field.name] ?? '').trim()
    ) {
      // Preserve legacy free-text values on existing records until the user picks a new option.
      checked = { value: String(existing[field.name]) };
    }
    if (checked.error) errors[field.name] = checked.error;
    else if (field.virtual) extras[field.name] = checked.value;
    else {
      data[field.name] = checked.value;
      state[field.name] = checked.value;
    }
  }

  for (const [name, value] of Object.entries(resource.force || {})) {
    data[name] = value;
  }

  // Force-created reference rows still need their required fields validated.
  if (Object.keys(errors).length) {
    throw unprocessable('Please correct the highlighted fields.', errors);
  }
  return { data, extras };
}

export async function checkUnique(resource, data, existingId = null) {
  const db = getDb();
  const checks = [];
  for (const rule of resource.unique || []) {
    const value = data[rule.field];
    if (isBlank(value)) continue;
    checks.push(
      db
        .prepare(
          `SELECT id FROM ${resource.table}
           WHERE lower(trim(${rule.field})) = lower(trim(?)) AND id <> ?`,
        )
        .get(String(value), existingId || 0)
        .then((row) => (row ? [rule.field, `${rule.label} is already in use.`] : null)),
    );
  }
  for (const rule of resource.uniqueComposite || []) {
    const clauses = [];
    const args = [];
    for (const field of rule.fields) {
      const normalize = (rule.normalize || []).find(([f]) => f === field);
      if (normalize?.includes('lower')) {
        clauses.push(`lower(trim(${field})) = lower(trim(?))`);
      } else {
        clauses.push(`${field} = ?`);
      }
      args.push(data[field] ?? '');
    }
    args.push(existingId || 0);
    checks.push(
      db
        .prepare(`SELECT id FROM ${resource.table} WHERE ${clauses.join(' AND ')} AND id <> ?`)
        .get(...args)
        .then((row) => (row ? [rule.fields[0], `${rule.label} already exists.`] : null)),
    );
  }
  const results = await Promise.all(checks);
  const errors = {};
  for (const result of results) {
    if (result) errors[result[0]] = result[1];
  }
  if (Object.keys(errors).length) throw conflict('A record with these values already exists.', errors);
}

async function writeAudit(actor, resource, recordId, action, before, after, reason = null) {
  await recordAudit({
    actor,
    entity: resource.table,
    recordId,
    action,
    before,
    after,
    reason,
  });
}

async function validateAccountParent(data, existingId = null) {
  if (!data || data.parent_id === undefined || data.parent_id === null) return;
  const parentId = Number(data.parent_id);
  if (existingId && parentId === Number(existingId)) {
    throw unprocessable('An account cannot be its own parent.', { parent_id: 'Select a different parent account.' });
  }
  let cursor = parentId;
  const seen = new Set();
  while (cursor) {
    if (existingId && cursor === Number(existingId)) {
      throw unprocessable('This parent would create a circular account hierarchy.', {
        parent_id: 'Select a parent that is not a descendant of this account.',
      });
    }
    if (seen.has(cursor)) break;
    seen.add(cursor);
    const row = await getDb().prepare('SELECT parent_id FROM accounts WHERE id = ?').get(cursor);
    if (!row) break;
    cursor = row.parent_id ? Number(row.parent_id) : null;
  }
}

export async function createRecord(resource, payload, user) {
  assertWrite(resource, user);
  const { data, extras } = validatePayload(resource, payload, { user });
  if (resource.table === 'items' && data.sale_price !== null && data.sale_price !== undefined) {
    const minSale = data.min_sale_price ?? 0;
    if (data.sale_price < minSale) {
      if (!payload.price_override) {
        throw unprocessable('Sale price cannot be below the minimum sale price.', {
          sale_price: 'Sale price is below the minimum sale price. An authorized override is required.',
        });
      }
      if (!hasPermission(user, 'masters.archive')) {
        throw forbidden('Only an administrator or manager may override the minimum sale price.');
      }
      if (!String(payload.price_override_reason || '').trim()) {
        throw unprocessable('An override reason is required.', {
          price_override_reason: 'Enter the reason for overriding the minimum sale price.',
        });
      }
    }
  }
  await checkUnique(resource, data);
  if (resource.table === 'accounts') await validateAccountParent(data);
  const cols = await tableColumns(resource.table);
  const now = nowIso();
  if (cols.has('created_at')) data.created_at = now;
  if (cols.has('created_by')) data.created_by = user.id;
  if (cols.has('updated_at')) data.updated_at = now;
  if (cols.has('updated_by')) data.updated_by = user.id;

  const id = await tx(async () => {
    await preparePersonCode(resource, data);
    const keys = Object.keys(data);
    const placeholders = keys.map(() => '?').join(', ');
    const inserted = await getDb()
      .prepare(`INSERT INTO ${resource.table} (${keys.join(', ')}) VALUES (${placeholders}) RETURNING id`)
      .get(...keys.map((k) => data[k]));
    const newId = Number(inserted.id);

    if (resource.table === 'accounts' && Number(data.opening_balance || 0) > 0) {
      await accountOpeningMovement(
        { id: newId, classification: data.classification || 'Asset' },
        Number(data.opening_balance),
        user,
        now,
      );
    }

    if (resource.table === 'items') {
      const opening = Number(extras.opening_qty || 0);
      if (opening > 0) {
        await insertStockMovement({
          itemId: newId,
          qtyChange: opening,
          source: 'opening',
          reason: 'Opening stock',
          userId: user.id,
          at: now,
        });
        await getDb().prepare('UPDATE items SET stock_qty = ? WHERE id = ?').run(opening, newId);
      }
      if (isBlank(data.barcode)) {
        const barcode = `LB${String(newId).padStart(10, '0')}`;
        await getDb().prepare('UPDATE items SET barcode = ? WHERE id = ?').run(barcode, newId);
      }
    }

    const after = await getDb().prepare(`SELECT * FROM ${resource.table} WHERE id = ?`).get(newId);
    await writeAudit(user, resource, newId, 'create', null, after);
    return newId;
  });
  invalidateMetaCache();

  return getRecord(resource, id, user);
}

export async function updateRecord(resource, id, payload, user) {
  assertWrite(resource, user);
  const before = await rawRecord(resource, id);
  const { data } = validatePayload(resource, payload, { user, existing: before });
  await checkUnique(resource, { ...before, ...data }, Number(id));
  if (resource.table === 'accounts') await validateAccountParent(data, Number(id));
  const cols = await tableColumns(resource.table);
  const now = nowIso();
  if (cols.has('updated_at')) data.updated_at = now;
  if (cols.has('updated_by')) data.updated_by = user.id;

  // Item-specific integrity rules (FR-ITM-011, FR-ITM-014, FR-ITM-015).
  let overrideReason = null;
  if (resource.table === 'items') {
    const salePrice = data.sale_price !== undefined ? data.sale_price : before.sale_price;
    const minSale = data.min_sale_price !== undefined ? data.min_sale_price : before.min_sale_price;
    if (salePrice < minSale) {
      if (!payload.price_override) {
        throw unprocessable('Sale price cannot be below the minimum sale price.', {
          sale_price: 'Sale price is below the minimum sale price. An authorized override is required.',
        });
      }
      if (!hasPermission(user, 'masters.archive')) {
        throw forbidden('Only an administrator or manager may override the minimum sale price.');
      }
      overrideReason = String(payload.price_override_reason || '').trim();
      if (!overrideReason) {
        throw unprocessable('An override reason is required.', {
          price_override_reason: 'Enter the reason for overriding the minimum sale price.',
        });
      }
    }
  }

  await tx(async () => {
    const keys = Object.keys(data).filter((k) => cols.has(k));
    if (keys.length) {
      const assignments = keys.map((k) => `${k} = ?`).join(', ');
      await getDb()
        .prepare(`UPDATE ${resource.table} SET ${assignments} WHERE id = ?`)
        .run(...keys.map((k) => data[k]), Number(id));
    }
    const after = await getDb().prepare(`SELECT * FROM ${resource.table} WHERE id = ?`).get(Number(id));

    if (resource.table === 'accounts' && before.opening_balance !== after.opening_balance) {
      await adjustOpeningBalance(after, before.opening_balance, after.opening_balance, user, now);
    }

    if (resource.table === 'items') {
      const priceFields = ['purchase_price', 'sale_price', 'sale_discount', 'min_sale_price'];
      const changed = priceFields.some((f) => before[f] !== after[f]);
      if (changed) {
        const beforePrices = Object.fromEntries(priceFields.map((f) => [f, before[f]]));
        const afterPrices = Object.fromEntries(priceFields.map((f) => [f, after[f]]));
        await getDb()
          .prepare(
            `INSERT INTO price_history (item_id, before_json, after_json, reason, user_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(
            Number(id),
            JSON.stringify(beforePrices),
            JSON.stringify(afterPrices),
            overrideReason || String(payload.price_reason || '').trim() || null,
            user.id,
            now,
          );
      }
    }

    await writeAudit(user, resource, id, 'update', before, after, overrideReason);
  });
  invalidateMetaCache();

  return getRecord(resource, id, user);
}

export async function archiveRecord(resource, id, user) {
  assertWrite(resource, user);
  if (!resource.archiveColumn) throw unprocessable('This record type cannot be archived.');
  const before = await rawRecord(resource, id);
  if (!before[resource.archiveColumn]) return getRecord(resource, id, user);
  await tx(async () => {
    await getDb()
      .prepare(`UPDATE ${resource.table} SET ${resource.archiveColumn} = 0 WHERE id = ?`)
      .run(Number(id));
    const after = await getDb().prepare(`SELECT * FROM ${resource.table} WHERE id = ?`).get(Number(id));
    await writeAudit(user, resource, id, 'archive', before, after);
  });
  invalidateMetaCache();
  return getRecord(resource, id, user);
}

export async function restoreRecord(resource, id, user) {
  assertWrite(resource, user);
  if (!resource.archiveColumn) throw unprocessable('This record type cannot be restored.');
  const before = await rawRecord(resource, id);
  await tx(async () => {
    await getDb()
      .prepare(`UPDATE ${resource.table} SET ${resource.archiveColumn} = 1 WHERE id = ?`)
      .run(Number(id));
    const after = await getDb().prepare(`SELECT * FROM ${resource.table} WHERE id = ?`).get(Number(id));
    await writeAudit(user, resource, id, 'restore', before, after);
  });
  invalidateMetaCache();
  return getRecord(resource, id, user);
}

export async function exportRows(resource, params, user) {
  assertRead(resource, user);
  const { where, args } = buildFilters(resource, params);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortable = resource.sortable || ['id'];
  const sort = sortable.includes(params.sort) ? params.sort : resource.defaultSort;
  const dir = String(params.dir || resource.defaultDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  return (await getDb()
    .prepare(`${buildSelect(resource)} ${whereSql} ORDER BY t.${sort} ${dir}, t.id ${dir}`)
    .all(...args))
    .map((row) => decorateRow(resource, row, user));
}

export async function insertStockMovement({ itemId, qtyChange, source, sourceRef = null, reason = null, userId = null, at = nowIso() }) {
  const conn = getDb();
  const item = await conn.prepare('SELECT stock_qty FROM items WHERE id = ?').get(Number(itemId));
  if (!item) throw notFound('Item not found');
  const beforeQty = item.stock_qty;
  const afterQty = beforeQty + Number(qtyChange);
  if (afterQty < 0) throw unprocessable('Stock quantity cannot become negative.');
  const inserted = await conn
    .prepare(
      `INSERT INTO stock_movements
         (item_id, qty_change, qty_before, qty_after, source, source_ref, reason, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .get(Number(itemId), Number(qtyChange), beforeQty, afterQty, source, sourceRef, reason, userId, at);
  await conn.prepare('UPDATE items SET stock_qty = ? WHERE id = ?').run(afterQty, Number(itemId));
  return Number(inserted.id);
}

export async function getItemHistory(itemId, user) {
  const db = getDb();
  const [rawMovements, rawPrices] = await Promise.all([
    db
      .prepare(
        `SELECT sm.*, u.full_name AS user_name
         FROM stock_movements sm LEFT JOIN users u ON u.id = sm.user_id
         WHERE sm.item_id = ? ORDER BY sm.created_at DESC, sm.id DESC LIMIT 200`,
      )
      .all(Number(itemId)),
    db
      .prepare(
        `SELECT ph.*, u.full_name AS user_name FROM price_history ph
         LEFT JOIN users u ON u.id = ph.user_id
         WHERE ph.item_id = ? ORDER BY ph.created_at DESC, ph.id DESC LIMIT 100`,
      )
      .all(Number(itemId)),
  ]);
  const movements = rawMovements.map((m) => ({
    ...m,
    qty_change: fromMinor(m.qty_change, 'qty'),
    qty_before: fromMinor(m.qty_before, 'qty'),
    qty_after: fromMinor(m.qty_after, 'qty'),
  }));
  const prices = rawPrices.map((p) => ({
    ...p,
    before: p.before_json ? JSON.parse(p.before_json) : null,
    after: p.after_json ? JSON.parse(p.after_json) : null,
  }));
  return { movements, prices };
}

export async function demandList(user) {
  const resource = getResource('items');
  const rows = (await getDb()
    .prepare(
      `SELECT t.*, rc.title AS category_id_label, rb.title AS brand_id_label
       FROM items t
       LEFT JOIN categories rc ON rc.id = t.category_id
       LEFT JOIN brands rb ON rb.id = t.brand_id
       WHERE t.active = 1 AND t.min_qty > 0 AND t.stock_qty <= t.min_qty
       ORDER BY (t.stock_qty - t.min_qty) ASC, t.title ASC`,
    )
    .all())
    .map((row) => decorateRow(resource, row, user));
  return rows;
}

export async function referenceOptions(name, user) {
  const ref = REFS[name];
  if (!ref) throw notFound('Unknown reference list');
  let sql = `SELECT id, ${ref.labelSql || ref.column} AS label FROM ${ref.table} WHERE active = 1`;
  const args = [];
  if (ref.kind) {
    sql += ' AND kind = ?';
    args.push(ref.kind);
  }
  sql += ` ORDER BY lower(${ref.labelSql || ref.column}) ASC`;
  const rows = await getDb().prepare(sql).all(...args);
  if (ref.kind !== 'city') return rows;
  return rows.map((row) => {
    const meta = cityMetadata(row.label);
    return meta ? { ...row, region: meta.region, aliases: meta.aliases } : row;
  });
}

export async function createReference(name, payload, user) {
  const ref = REFS[name];
  if (!ref) throw notFound('Unknown reference list');
  if (!ref.inline) throw forbidden('This reference list does not support inline creation.');
  const raw = payload.title ?? payload.label ?? payload.name;
  const title = String(raw ?? '').trim();
  if (!title) throw unprocessable('A value is required.', { title: 'Enter a value.' });
  if (title.length > 160) throw unprocessable('Value is too long.', { title: 'Use 160 characters or fewer.' });

  const db = getDb();
  const params = ref.kind ? [ref.kind, title] : [title];
  const existing = await db
    .prepare(
      ref.kind
        ? `SELECT id, ${ref.column} AS label FROM ${ref.table} WHERE kind = ? AND lower(title) = lower(?)`
        : `SELECT id, ${ref.column} AS label FROM ${ref.table} WHERE lower(${ref.column}) = lower(?)`,
    )
    .get(...params);
  if (existing) return { ...existing, existing: true };

  const now = nowIso();
  let id;
  if (ref.table === 'locations') {
    id = Number(
      (await db
        .prepare('INSERT INTO locations (kind, title, active, created_at) VALUES (?, ?, 1, ?) RETURNING id')
        .get(ref.kind, title, now)).id,
    );
  } else if (ref.table === 'customer_groups' || ref.table === 'supplier_groups') {
    id = Number(
      (await db
        .prepare(`INSERT INTO ${ref.table} (title, active, created_at) VALUES (?, 1, ?) RETURNING id`)
        .get(title, now)).id,
    );
  } else if (ref.table === 'categories') {
    id = Number(
      (await db
        .prepare('INSERT INTO categories (title, active, created_at) VALUES (?, 1, ?) RETURNING id')
        .get(title, now)).id,
    );
  } else if (ref.table === 'measures' || ref.table === 'brands') {
    id = Number(
      (await db
        .prepare(`INSERT INTO ${ref.table} (title, active, created_at) VALUES (?, 1, ?) RETURNING id`)
        .get(title, now)).id,
    );
  } else {
    throw forbidden('This reference list does not support inline creation.');
  }

  await recordAudit({ actor: user, entity: ref.table, recordId: id, action: 'create', after: { title } });
  return { id, label: title, existing: false };
}

export function visibleResourceMeta(resource, user) {
  const fields = visibleFields(resource, user, hasPermission).map((f) => ({ ...f }));
  return {
    key: resource.key,
    title: resource.title,
    singular: resource.singular,
    description: resource.description,
    table: resource.table,
    listColumns: resource.listColumns,
    searchFields: resource.searchFields,
    sortable: resource.sortable || ['id'],
    defaultSort: resource.defaultSort,
    defaultDir: resource.defaultDir,
    pageSize: resource.pageSize,
    filters: (resource.filters || []).map((f) => ({ ...f })),
    dateField: resource.dateField || null,
    fields,
    archiveColumn: resource.archiveColumn || null,
    permissions: {
      read: hasPermission(user, resource.permission.read),
      write: hasPermission(user, resource.permission.write),
      archive: resource.archiveColumn ? hasPermission(user, resource.permission.write) : false,
    },
  };
}

export async function nextCode(prefix) {
  const n = Number((await getDb().prepare('SELECT COALESCE(MAX(id), 0) + 1 AS n FROM stock_audits').get()).n);
  return `${prefix}${String(n).padStart(6, '0')}`;
}

export const _test = { displayName, escapeLike, todayIso };
