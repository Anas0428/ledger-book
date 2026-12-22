import { getDb, nowIso, todayIso, tx } from '../db/database.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, notFound, unprocessable } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor, toMinor } from '../core/money.js';
import { isValidDate, cleanText } from '../core/validation.js';
import { insertAccountMovement, ensureSystemAccount } from './accountService.js';
import { insertStockMovement } from './masterService.js';
import { saveSlip, cancelSlip, slipMetadata, renderSlipPdf } from './slipService.js';
import { tradeBalances, previousPartyBalance } from './balanceService.js';
import { normalizeLanguage } from '../i18n/index.js';

const DOC = {
  sale: {
    docType: 'sale',
    table: 'sales_transactions',
    linesTable: 'sale_lines',
    lineFk: 'sale_id',
    partyTable: 'customers',
    partyFk: 'customer_id',
    partyLabel: 'customer_name',
    priceColumn: 'unit_price',
    prefix: 'SO',
    title: 'Sale',
    readPerm: 'sales.read',
    writePerm: 'sales.write',
    cancelPerm: 'sales.cancel',
    stockSign: -1,
    flow: 'out',
    debitAccount: '1100',
    creditAccount: '4000',
  },
  purchase: {
    docType: 'purchase',
    table: 'purchase_transactions',
    linesTable: 'purchase_lines',
    lineFk: 'purchase_id',
    partyTable: 'suppliers',
    partyFk: 'supplier_id',
    partyLabel: 'supplier_name',
    priceColumn: 'unit_cost',
    prefix: 'PO',
    title: 'Purchase',
    readPerm: 'purchases.read',
    writePerm: 'purchases.write',
    cancelPerm: 'purchases.cancel',
    stockSign: 1,
    flow: 'in',
    debitAccount: '1200',
    creditAccount: '2000',
  },
};

function configFor(docType) {
  const config = DOC[docType];
  if (!config) throw notFound('Unknown document type');
  return config;
}

function assertRead(config, user) {
  if (!hasPermission(user, config.readPerm)) {
    throw forbidden(`You do not have permission to view ${config.title.toLowerCase()}s.`);
  }
}
function assertWrite(config, user) {
  if (!hasPermission(user, config.writePerm)) {
    throw forbidden(`You do not have permission to create ${config.title.toLowerCase()}s.`);
  }
}
function assertCancel(config, user) {
  if (!hasPermission(user, config.cancelPerm)) {
    throw forbidden(`You do not have permission to cancel ${config.title.toLowerCase()}s.`);
  }
}

function partyName(row) {
  if (!row) return '';
  if (row.account_title && String(row.account_title).trim()) return String(row.account_title).trim();
  return [row.first_name, row.last_name].filter(Boolean).join(' ').trim();
}

function money(value, field, errors, { required = false, allowNegative = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) errors[field] = 'This field is required.';
    return 0;
  }
  const minor = toMinor(value, 'money');
  if (!Number.isFinite(minor) || (!allowNegative && minor < 0)) {
    errors[field] = 'Enter a valid non-negative amount.';
    return 0;
  }
  return minor;
}

function parseLines(config, rawLines, errors) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    errors.lines = 'Add at least one line item.';
    throw unprocessable('Add at least one line item.', errors);
  }
  const lines = [];
  rawLines.forEach((raw, index) => {
    const prefix = `lines.${index}`;
    const itemId = Number(raw?.item_id);
    if (!itemId) errors[`${prefix}.item_id`] = 'Select an item.';
    const qty = toMinor(raw?.qty, 'qty');
    if (!Number.isFinite(qty) || qty <= 0) errors[`${prefix}.qty`] = 'Quantity must be greater than zero.';
    const priceRaw = raw?.[config.priceColumn] ?? raw?.unit_price ?? raw?.unit_cost ?? raw?.rate;
    const price = toMinor(priceRaw, 'money');
    if (!Number.isFinite(price) || price < 0) errors[`${prefix}.price`] = 'Enter a valid unit price.';
    const discount = money(raw?.discount, `${prefix}.discount`, errors) || 0;
    if (!itemId || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) return;
    const gross = Math.round((qty * price) / 1000);
    if (discount > gross) {
      errors[`${prefix}.discount`] = 'Discount cannot exceed the line amount.';
      return;
    }
    lines.push({
      item_id: itemId,
      description: cleanText(raw?.description) || null,
      unit: cleanText(raw?.unit) || null,
      qty,
      price,
      discount,
      gross,
      line_total: gross - discount,
      sort_order: index,
    });
  });
  if (Object.keys(errors).length) {
    throw unprocessable('Please correct the highlighted line items.', errors);
  }
  return lines;
}

function mapTransaction(row) {
  if (!row) return null;
  return {
    ...row,
    subtotal: fromMinor(row.subtotal, 'money'),
    discount_total: fromMinor(row.discount_total, 'money'),
    tax_total: fromMinor(row.tax_total, 'money'),
    additional_charges: fromMinor(row.additional_charges, 'money'),
    total: fromMinor(row.total, 'money'),
  };
}

function mapLine(line, config) {
  return {
    ...line,
    qty: fromMinor(line.qty, 'qty'),
    unit_price: config.priceColumn === 'unit_price' ? fromMinor(line.unit_price, 'money') : undefined,
    unit_cost: config.priceColumn === 'unit_cost' ? fromMinor(line.unit_cost, 'money') : undefined,
    discount: fromMinor(line.discount, 'money'),
    line_total: fromMinor(line.line_total, 'money'),
  };
}

export async function listTrades(docType, params = {}, user) {
  const config = configFor(docType);
  assertRead(config, user);
  const db = getDb();
  const where = [];
  const args = [];
  const q = String(params.q || '').trim();
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push(
      `(t.number LIKE ? ESCAPE '\\' OR p.account_title LIKE ? ESCAPE '\\' OR trim(p.first_name || ' ' || COALESCE(p.last_name, '')) LIKE ? ESCAPE '\\')`,
    );
    args.push(like, like, like);
  }
  if (params.status && ['finalized', 'cancelled'].includes(params.status)) {
    where.push('t.status = ?');
    args.push(params.status);
  }
  if (params.from) {
    where.push('t.document_date >= ?');
    args.push(String(params.from).slice(0, 10));
  }
  if (params.to) {
    where.push('t.document_date <= ?');
    args.push(String(params.to).slice(0, 10));
  }
  const partyId = Number(params.party_id);
  if (partyId) {
    where.push(`t.${config.partyFk} = ?`);
    args.push(partyId);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 25));
  const requestedPage = Math.max(1, Number(params.page) || 1);
  const sortable = ['id', 'number', 'document_date', 'total', 'created_at', 'status'];
  const sort = sortable.includes(params.sort) ? params.sort : 'id';
  const dir = String(params.dir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const rowsSql = `SELECT t.*, p.account_title AS party_account_title, p.first_name AS party_first_name, p.last_name AS party_last_name,
              s.slip_no, s.status AS slip_status, s.filename AS slip_filename,
              (SELECT COUNT(*) FROM ${config.linesTable} l WHERE l.${config.lineFk} = t.id) AS line_count
       FROM ${config.table} t
       LEFT JOIN ${config.partyTable} p ON p.id = t.${config.partyFk}
       LEFT JOIN slips s ON s.doc_type = ? AND s.transaction_id = t.id
       ${whereSql}
       ORDER BY t.${sort} ${dir}, t.id ${dir} LIMIT ? OFFSET ?`;

  const [totalRow, initialRows] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM ${config.table} t LEFT JOIN ${config.partyTable} p ON p.id = t.${config.partyFk} ${whereSql}`,
      )
      .get(...args),
    db.prepare(rowsSql).all(docType, ...args, pageSize, (requestedPage - 1) * pageSize),
  ]);
  const total = totalRow.n;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, requestedPage);
  const rows = page === requestedPage
    ? initialRows
    : await db.prepare(rowsSql).all(docType, ...args, pageSize, (page - 1) * pageSize);

  return {
    rows: rows.map((row) => ({
      ...mapTransaction(row),
      party_name: partyName({
        account_title: row.party_account_title,
        first_name: row.party_first_name,
        last_name: row.party_last_name,
      }),
      party_account_title: undefined,
      party_first_name: undefined,
      party_last_name: undefined,
      can_cancel: row.status === 'finalized' && hasPermission(user, config.cancelPerm),
      can_edit: hasPermission(user, config.writePerm),
    })),
    total,
    page,
    pageSize,
    pages,
    sort,
    dir: dir.toLowerCase(),
  };
}

/** Render a draft (unsaved) slip preview for the current form values. */
export async function previewTradePdf(docType, payload = {}, user, lang = 'en') {
  const config = configFor(docType);
  assertWrite(config, user);
  const db = getDb();
  const errors = {};
  const partyId = Number(payload.party_id ?? payload[config.partyFk]);
  const party = partyId ? await db.prepare(`SELECT * FROM ${config.partyTable} WHERE id = ?`).get(partyId) : null;
  if (!party) throw unprocessable('Select a valid party before previewing.', { party_id: 'Select a party.' });
  let documentDate = String(payload.document_date || payload.date || todayIso()).slice(0, 10);
  if (!isValidDate(documentDate)) documentDate = todayIso();
  const notes = cleanText(payload.notes);
  const taxTotal = money(payload.tax_total ?? payload.tax, 'tax_total', errors) || 0;
  const additionalCharges = money(payload.additional_charges, 'additional_charges', errors) || 0;
  const lines = parseLines(config, payload.lines, errors);
  const itemIds = [...new Set(lines.map((l) => l.item_id))];
  const items = await db
    .prepare(`SELECT id, title FROM items WHERE id IN (${itemIds.map(() => '?').join(',')})`)
    .all(...itemIds);
  const itemMap = new Map(items.map((item) => [Number(item.id), item]));
  const storedLines = lines.map((line) => ({
    description: line.description || itemMap.get(line.item_id)?.title || 'Item',
    unit: line.unit,
    qty: line.qty,
    [config.priceColumn]: line.price,
    discount: line.discount,
    line_total: line.line_total,
  }));
  const subtotal = lines.reduce((sum, line) => sum + line.gross, 0);
  const discountTotal = lines.reduce((sum, line) => sum + line.discount, 0);
  const total = subtotal - discountTotal + taxTotal + additionalCharges;
  const transaction = {
    id: 0,
    number: `${config.prefix}-DRAFT`,
    document_date: documentDate,
    status: 'draft',
    subtotal,
    discount_total: discountTotal,
    tax_total: taxTotal,
    additional_charges: additionalCharges,
    total,
    notes,
  };
  const excludeId = Number(payload.id || payload.transaction_id) || null;
  const previous = await previousPartyBalance(docType, partyId, documentDate, excludeId);
  const currentBill = fromMinor(total, 'money');
  const balances = {
    previous_balance: previous,
    current_bill: currentBill,
    final_balance: Number((previous + currentBill).toFixed(2)),
  };
  const buffer = await renderSlipPdf({
    docType,
    transaction,
    party,
    lines: storedLines,
    slipNo: `${config.prefix}-PREVIEW`,
    balances,
    lang: normalizeLanguage(lang),
  });
  return {
    buffer,
    filename: `${docType === 'sale' ? 'sales' : 'purchase'}-slip-preview.pdf`,
    contentType: 'application/pdf',
  };
}

export async function getTrade(docType, id, user) {
  const config = configFor(docType);
  assertRead(config, user);
  const db = getDb();
  const row = await db
    .prepare(
      `SELECT t.*, u.full_name AS created_by_name, c.full_name AS cancelled_by_name
       FROM ${config.table} t
       LEFT JOIN users u ON u.id = t.created_by
       LEFT JOIN users c ON c.id = t.cancelled_by
       WHERE t.id = ?`,
    )
    .get(Number(id));
  if (!row) throw notFound(`${config.title} not found`);
  const [party, lines, slip, ledger, balances] = await Promise.all([
    db.prepare(`SELECT * FROM ${config.partyTable} WHERE id = ?`).get(Number(row[config.partyFk])),
    db
      .prepare(
        `SELECT l.*, i.title AS item_title, i.manual_code AS item_code, m.abbreviation AS measure_abbreviation
         FROM ${config.linesTable} l
         LEFT JOIN items i ON i.id = l.item_id
         LEFT JOIN measures m ON m.id = i.measure_id
         WHERE l.${config.lineFk} = ? ORDER BY l.sort_order, l.id`,
      )
      .all(row.id),
    db
      .prepare(
        `SELECT s.*, g.full_name AS generated_by_name, e.full_name AS last_exported_by_name
         FROM slips s LEFT JOIN users g ON g.id = s.generated_by LEFT JOIN users e ON e.id = s.last_exported_by
         WHERE s.doc_type = ? AND s.transaction_id = ?`,
      )
      .get(docType, row.id),
    db
      .prepare(
        `SELECT m.*, a.code AS current_account_code, a.title AS current_account_name
         FROM account_movements m LEFT JOIN accounts a ON a.id = m.account_id
         WHERE m.source_type = ? AND m.source_id = ? ORDER BY m.id`,
      )
      .all(docType, row.id),
    tradeBalances(docType, row, row[config.partyFk]),
  ]);

  return {
    transaction: mapTransaction(row),
    party: party ? { ...party, display_name: partyName(party) } : null,
    lines: lines.map((line) => mapLine(line, config)),
    slip: slipMetadata(slip),
    balances,
    ledger_entries: ledger.map((entry) => ({
      ...entry,
      amount: fromMinor(entry.amount, 'money'),
    })),
    permissions: {
      write: hasPermission(user, config.writePerm),
      edit: hasPermission(user, config.writePerm),
      cancel: hasPermission(user, config.cancelPerm),
      can_cancel: row.status === 'finalized' && hasPermission(user, config.cancelPerm),
    },
  };
}

async function nextDocumentNumber(config, id) {
  return `${config.prefix}-${String(Number(id)).padStart(6, '0')}`;
}

export async function createTrade(docType, payload = {}, user, lang = 'en') {
  const config = configFor(docType);
  assertWrite(config, user);
  const db = getDb();
  const errors = {};

  const partyId = Number(payload.party_id ?? payload[config.partyFk]);
  if (!partyId) errors.party_id = 'Select a party.';
  const party = partyId ? await db.prepare(`SELECT * FROM ${config.partyTable} WHERE id = ?`).get(partyId) : null;
  if (partyId && !party) errors.party_id = 'The selected party does not exist.';
  if (party && party.active === 0) errors.party_id = 'The selected party is archived.';

  let documentDate = String(payload.document_date || payload.date || todayIso()).slice(0, 10);
  if (!isValidDate(documentDate)) {
    errors.document_date = 'Enter a valid document date.';
    documentDate = todayIso();
  }
  const notes = cleanText(payload.notes);
  const taxTotal = money(payload.tax_total ?? payload.tax, 'tax_total', errors) || 0;
  const additionalCharges = money(payload.additional_charges, 'additional_charges', errors) || 0;

  let lines = [];
  try {
    lines = parseLines(config, payload.lines, errors);
  } catch (error) {
    if (Object.keys(errors).length) throw unprocessable('Please correct the highlighted fields.', errors);
    throw error;
  }
  if (Object.keys(errors).length) {
    throw unprocessable('Please correct the highlighted fields.', errors);
  }

  const itemIds = [...new Set(lines.map((l) => l.item_id))];
  const items = await db
    .prepare(
      `SELECT i.*, m.abbreviation AS measure_abbreviation, m.title AS measure_title
       FROM items i LEFT JOIN measures m ON m.id = i.measure_id
       WHERE i.id IN (${itemIds.map(() => '?').join(',')})`,
    )
    .all(...itemIds);
  const itemMap = new Map(items.map((item) => [Number(item.id), item]));
  for (const [index, line] of lines.entries()) {
    const item = itemMap.get(line.item_id);
    if (!item) {
      throw unprocessable('Please correct the highlighted line items.', {
        [`lines.${index}.item_id`]: 'The selected item does not exist.',
      });
    }
    if (item.active === 0) {
      throw unprocessable('Please correct the highlighted line items.', {
        [`lines.${index}.item_id`]: 'The selected item is archived.',
      });
    }
    if (!line.description) line.description = item.title;
    if (!line.unit) line.unit = item.measure_abbreviation || null;
  }

  const subtotal = lines.reduce((sum, line) => sum + line.gross, 0);
  const discountTotal = lines.reduce((sum, line) => sum + line.discount, 0);
  const total = subtotal - discountTotal + taxTotal + additionalCharges;

  const at = nowIso();
  let tradeId;
  await tx(async () => {
    const placeholder = `TMP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const inserted = await db
      .prepare(
        `INSERT INTO ${config.table}
           (number, document_date, ${config.partyFk}, status, subtotal, discount_total, tax_total,
            additional_charges, total, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, 'finalized', ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .get(
        placeholder,
        documentDate,
        partyId,
        subtotal,
        discountTotal,
        taxTotal,
        additionalCharges,
        total,
        notes,
        user.id,
        at,
        at,
      );
    tradeId = Number(inserted.id);
    const number = await nextDocumentNumber(config, tradeId);
    await db.prepare(`UPDATE ${config.table} SET number = ? WHERE id = ?`).run(number, tradeId);

    for (const line of lines) {
      await db
        .prepare(
          `INSERT INTO ${config.linesTable}
             (${config.lineFk}, item_id, description, unit, qty, ${config.priceColumn}, discount, line_total, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          tradeId,
          line.item_id,
          line.description,
          line.unit,
          line.qty,
          line.price,
          line.discount,
          line.line_total,
          line.sort_order,
        );
      await insertStockMovement({
        itemId: line.item_id,
        qtyChange: config.stockSign * line.qty,
        source: docType,
        sourceRef: number,
        reason: `${config.title} ${number}`,
        userId: user.id,
        at,
      });
    }

    const debitAccount = await ensureSystemAccount(
      config.debitAccount,
      docType === 'sale' ? 'Accounts Receivable' : 'Inventory',
      'Asset',
    );
    const creditAccount = await ensureSystemAccount(
      config.creditAccount,
      docType === 'sale' ? 'Sales' : 'Accounts Payable',
      docType === 'sale' ? 'Income' : 'Liability',
    );
    const narration = `${config.title} ${number} - ${partyName(party)}`;
    const debitId = await insertAccountMovement({
      accountId: debitAccount.id,
      amountMinor: total,
      direction: 'debit',
      source: docType,
      sourceType: docType,
      sourceId: tradeId,
      sourceRef: number,
      note: narration,
      transactionDate: documentDate,
      userId: user.id,
      at,
    });
    await insertAccountMovement({
      accountId: creditAccount.id,
      amountMinor: total,
      direction: 'credit',
      source: docType,
      sourceType: docType,
      sourceId: tradeId,
      sourceRef: number,
      note: narration,
      transactionDate: documentDate,
      userId: user.id,
      at,
    });

    await recordAudit({
      actor: user,
      entity: config.table,
      recordId: tradeId,
      action: 'finalize',
      after: {
        id: tradeId,
        number,
        document_date: documentDate,
        party_id: partyId,
        party_name: partyName(party),
        subtotal: fromMinor(subtotal, 'money'),
        discount_total: fromMinor(discountTotal, 'money'),
        tax_total: fromMinor(taxTotal, 'money'),
        additional_charges: fromMinor(additionalCharges, 'money'),
        total: fromMinor(total, 'money'),
        lines: lines.length,
        debit_entry_id: debitId,
      },
    });
  });

  // Persist the slip PDF. A generation failure must not lose the finalized transaction.
  let slip = null;
  let slipError = null;
  try {
    slip = await saveSlip(docType, tradeId, user, { lang: normalizeLanguage(lang) });
  } catch (error) {
    slipError = error?.message || 'Slip PDF generation failed.';
    try {
      await recordAudit({
        actor: user,
        entity: 'slips',
        recordId: tradeId,
        action: 'slip_generation_failed',
        after: { doc_type: docType, transaction_id: tradeId, stage: 'generate', error: slipError },
        reason: slipError,
      });
    } catch {
      /* ignore audit failure */
    }
  }

  const record = await getTrade(docType, tradeId, user);
  return { ...record, slip_error: slipError };
}

export async function updateTrade(docType, id, payload = {}, user, lang = 'en') {
  const config = configFor(docType);
  assertWrite(config, user);
  const db = getDb();
  const tradeId = Number(id);
  const existing = await db.prepare(`SELECT * FROM ${config.table} WHERE id = ?`).get(tradeId);
  if (!existing) throw notFound(`${config.title} not found`);
  const oldLines = await db
    .prepare(`SELECT * FROM ${config.linesTable} WHERE ${config.lineFk} = ? ORDER BY sort_order, id`)
    .all(tradeId);
  const errors = {};

  const partyId = Number(payload.party_id ?? payload[config.partyFk] ?? existing[config.partyFk]);
  if (!partyId) errors.party_id = 'Select a party.';
  const party = partyId ? await db.prepare(`SELECT * FROM ${config.partyTable} WHERE id = ?`).get(partyId) : null;
  if (partyId && !party) errors.party_id = 'The selected party does not exist.';
  if (party && party.active === 0 && partyId !== Number(existing[config.partyFk])) {
    errors.party_id = 'The selected party is archived.';
  }

  let documentDate = String(payload.document_date || payload.date || existing.document_date || todayIso()).slice(0, 10);
  if (!isValidDate(documentDate)) {
    errors.document_date = 'Enter a valid document date.';
    documentDate = String(existing.document_date || todayIso()).slice(0, 10);
  }
  const notes = payload.notes !== undefined ? cleanText(payload.notes) : existing.notes;
  const taxTotal =
    payload.tax_total !== undefined || payload.tax !== undefined
      ? money(payload.tax_total ?? payload.tax, 'tax_total', errors) || 0
      : Number(existing.tax_total || 0);
  const additionalCharges =
    payload.additional_charges !== undefined
      ? money(payload.additional_charges, 'additional_charges', errors) || 0
      : Number(existing.additional_charges || 0);

  let lines = [];
  try {
    const rawLines =
      payload.lines !== undefined
        ? payload.lines
        : oldLines.map((line) => ({
            item_id: line.item_id,
            description: line.description,
            unit: line.unit,
            qty: fromMinor(line.qty, 'qty'),
            [config.priceColumn]: fromMinor(line[config.priceColumn], 'money'),
            discount: fromMinor(line.discount, 'money'),
          }));
    lines = parseLines(config, rawLines, errors);
  } catch (error) {
    if (Object.keys(errors).length) throw unprocessable('Please correct the highlighted fields.', errors);
    throw error;
  }
  if (Object.keys(errors).length) {
    throw unprocessable('Please correct the highlighted fields.', errors);
  }

  const itemIds = [...new Set(lines.map((l) => l.item_id))];
  const items = await db
    .prepare(
      `SELECT i.*, m.abbreviation AS measure_abbreviation, m.title AS measure_title
       FROM items i LEFT JOIN measures m ON m.id = i.measure_id
       WHERE i.id IN (${itemIds.map(() => '?').join(',')})`,
    )
    .all(...itemIds);
  const itemMap = new Map(items.map((item) => [Number(item.id), item]));
  const oldItemIds = new Set(oldLines.map((line) => Number(line.item_id)));
  for (const [index, line] of lines.entries()) {
    const item = itemMap.get(line.item_id);
    if (!item) {
      throw unprocessable('Please correct the highlighted line items.', {
        [`lines.${index}.item_id`]: 'The selected item does not exist.',
      });
    }
    if (item.active === 0 && !oldItemIds.has(line.item_id)) {
      throw unprocessable('Please correct the highlighted line items.', {
        [`lines.${index}.item_id`]: 'The selected item is archived.',
      });
    }
    if (!line.description) line.description = item.title;
    if (!line.unit) line.unit = item.measure_abbreviation || null;
  }

  const subtotal = lines.reduce((sum, line) => sum + line.gross, 0);
  const discountTotal = lines.reduce((sum, line) => sum + line.discount, 0);
  const total = subtotal - discountTotal + taxTotal + additionalCharges;
  const at = nowIso();
  const number = existing.number;

  await tx(async () => {
    if (existing.status === 'finalized') {
      for (const line of oldLines) {
        await insertStockMovement({
          itemId: line.item_id,
          qtyChange: -config.stockSign * line.qty,
          source: `${docType}_edit`,
          sourceRef: number,
          reason: `Edit reversal for ${config.title.toLowerCase()} ${number}`,
          userId: user.id,
          at,
        });
      }
      const posted = await db
        .prepare(
          `SELECT m.* FROM account_movements m
           WHERE m.source_type = ? AND m.source_id = ? AND m.status = 'posted'
             AND m.reversal_of_id IS NULL
           ORDER BY m.id`,
        )
        .all(docType, tradeId);
      for (const entry of posted) {
        await db.prepare("UPDATE account_movements SET status = 'reversed' WHERE id = ?").run(entry.id);
        await insertAccountMovement({
          accountId: entry.account_id,
          amountMinor: entry.amount,
          direction: entry.direction === 'debit' ? 'credit' : 'debit',
          source: `${docType}_edit`,
          sourceType: docType,
          sourceId: tradeId,
          sourceRef: number,
          note: `Edit adjustment for ${config.title.toLowerCase()} ${number}`,
          transactionDate: entry.transaction_date || String(existing.document_date || '').slice(0, 10),
          userId: user.id,
          at,
          reversalOfId: entry.id,
        });
      }
    }

    await db
      .prepare(
        `UPDATE ${config.table}
         SET document_date = ?, ${config.partyFk} = ?, subtotal = ?, discount_total = ?, tax_total = ?,
             additional_charges = ?, total = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        documentDate,
        partyId,
        subtotal,
        discountTotal,
        taxTotal,
        additionalCharges,
        total,
        notes,
        at,
        tradeId,
      );

    await db.prepare(`DELETE FROM ${config.linesTable} WHERE ${config.lineFk} = ?`).run(tradeId);
    for (const line of lines) {
      await db
        .prepare(
          `INSERT INTO ${config.linesTable}
             (${config.lineFk}, item_id, description, unit, qty, ${config.priceColumn}, discount, line_total, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          tradeId,
          line.item_id,
          line.description,
          line.unit,
          line.qty,
          line.price,
          line.discount,
          line.line_total,
          line.sort_order,
        );
      if (existing.status === 'finalized') {
        await insertStockMovement({
          itemId: line.item_id,
          qtyChange: config.stockSign * line.qty,
          source: docType,
          sourceRef: number,
          reason: `${config.title} ${number} (edited)`,
          userId: user.id,
          at,
        });
      }
    }

    if (existing.status === 'finalized') {
      const debitAccount = await ensureSystemAccount(
        config.debitAccount,
        docType === 'sale' ? 'Accounts Receivable' : 'Inventory',
        'Asset',
      );
      const creditAccount = await ensureSystemAccount(
        config.creditAccount,
        docType === 'sale' ? 'Sales' : 'Accounts Payable',
        docType === 'sale' ? 'Income' : 'Liability',
      );
      const narration = `${config.title} ${number} - ${partyName(party)} (edited)`;
      await insertAccountMovement({
        accountId: debitAccount.id,
        amountMinor: total,
        direction: 'debit',
        source: docType,
        sourceType: docType,
        sourceId: tradeId,
        sourceRef: number,
        note: narration,
        transactionDate: documentDate,
        userId: user.id,
        at,
      });
      await insertAccountMovement({
        accountId: creditAccount.id,
        amountMinor: total,
        direction: 'credit',
        source: docType,
        sourceType: docType,
        sourceId: tradeId,
        sourceRef: number,
        note: narration,
        transactionDate: documentDate,
        userId: user.id,
        at,
      });
    }

    await recordAudit({
      actor: user,
      entity: config.table,
      recordId: tradeId,
      action: 'update',
      before: {
        id: tradeId,
        number,
        document_date: existing.document_date,
        party_id: existing[config.partyFk],
        subtotal: fromMinor(existing.subtotal, 'money'),
        discount_total: fromMinor(existing.discount_total, 'money'),
        tax_total: fromMinor(existing.tax_total, 'money'),
        additional_charges: fromMinor(existing.additional_charges, 'money'),
        total: fromMinor(existing.total, 'money'),
        notes: existing.notes,
        lines: oldLines.length,
      },
      after: {
        id: tradeId,
        number,
        document_date: documentDate,
        party_id: partyId,
        party_name: partyName(party),
        subtotal: fromMinor(subtotal, 'money'),
        discount_total: fromMinor(discountTotal, 'money'),
        tax_total: fromMinor(taxTotal, 'money'),
        additional_charges: fromMinor(additionalCharges, 'money'),
        total: fromMinor(total, 'money'),
        notes,
        lines: lines.length,
      },
      reason: cleanText(payload.reason) || 'Transaction edited',
    });
  });

  let slip = null;
  let slipError = null;
  const existingSlip = await db
    .prepare('SELECT id FROM slips WHERE doc_type = ? AND transaction_id = ?')
    .get(docType, tradeId);
  if (existingSlip) {
    try {
      slip = await saveSlip(docType, tradeId, user, {
        regenerate: true,
        reason: cleanText(payload.reason) || 'Transaction edited',
        lang: normalizeLanguage(lang),
      });
    } catch (error) {
      slipError = error?.message || 'Slip PDF regeneration failed.';
    }
  }

  const record = await getTrade(docType, tradeId, user);
  return { ...record, slip, slip_error: slipError };
}

export async function cancelTrade(docType, id, payload = {}, user) {
  const config = configFor(docType);
  assertCancel(config, user);
  const db = getDb();
  const transaction = await db.prepare(`SELECT * FROM ${config.table} WHERE id = ?`).get(Number(id));
  if (!transaction) throw notFound(`${config.title} not found`);
  if (transaction.status === 'cancelled') {
    throw unprocessable(`${config.title} ${transaction.number} is already cancelled.`);
  }
  const reason = String(payload?.reason || '').trim();
  if (reason.length < 3) {
    throw unprocessable('A cancellation reason is required.', {
      reason: 'Enter a reason of at least 3 characters.',
    });
  }
  const lines = await db
    .prepare(`SELECT * FROM ${config.linesTable} WHERE ${config.lineFk} = ? ORDER BY sort_order, id`)
    .all(transaction.id);
  const at = nowIso();
  let today = todayIso();
  if (payload?.transaction_date) {
    const requested = String(payload.transaction_date).slice(0, 10);
    if (!isValidDate(requested)) {
      throw unprocessable('Enter a valid cancellation date.', {
        transaction_date: 'Enter a valid date.',
      });
    }
    today = requested;
  }

  await tx(async () => {
    await db
      .prepare(
        `UPDATE ${config.table}
         SET status = 'cancelled', cancelled_by = ?, cancelled_at = ?, cancel_reason = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(user.id, at, reason, at, transaction.id);

    for (const line of lines) {
      await insertStockMovement({
        itemId: line.item_id,
        qtyChange: -config.stockSign * line.qty,
        source: `${docType}_cancel`,
        sourceRef: transaction.number,
        reason: `Cancel ${config.title.toLowerCase()} ${transaction.number}: ${reason}`,
        userId: user.id,
        at,
      });
    }

    const originals = await db
      .prepare(
        `SELECT m.* FROM account_movements m
         WHERE m.source_type = ? AND m.source_id = ? AND m.reversal_of_id IS NULL AND m.status = 'posted'
         ORDER BY m.id`,
      )
      .all(docType, transaction.id);
    for (const entry of originals) {
      await db.prepare("UPDATE account_movements SET status = 'reversed' WHERE id = ?").run(entry.id);
      await insertAccountMovement({
        accountId: entry.account_id,
        amountMinor: entry.amount,
        direction: entry.direction === 'debit' ? 'credit' : 'debit',
        source: `${docType}_cancel`,
        sourceType: docType,
        sourceId: transaction.id,
        sourceRef: transaction.number,
        note: `Cancellation of ${config.title.toLowerCase()} ${transaction.number}: ${reason}`,
        transactionDate: today,
        userId: user.id,
        at,
        reversalOfId: entry.id,
      });
    }

    await recordAudit({
      actor: user,
      entity: config.table,
      recordId: transaction.id,
      action: 'cancel',
      before: { status: transaction.status },
      after: {
        id: transaction.id,
        number: transaction.number,
        status: 'cancelled',
        reversed_entries: originals.length,
      },
      reason,
    });
  });

  try {
    await cancelSlip(docType, transaction.id, user, reason, at);
  } catch {
    /* slip cancellation is best-effort; transaction cancellation is already committed */
  }

  return getTrade(docType, id, user);
}
