import { getDb, nowIso, todayIso, tx } from '../db/database.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, notFound, unprocessable, conflict } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor, toMinor } from '../core/money.js';
import { isValidDate, cleanText } from '../core/validation.js';
import { insertAccountMovement, nextVoucherNo } from './accountService.js';

export function normalizeVoucherNo(value) {
  return String(value ?? '').trim();
}

function assertVoucherRead(user) {
  if (!hasPermission(user, 'ledger.read') && !hasPermission(user, 'accounts.read')) {
    throw forbidden('You do not have permission to view vouchers.');
  }
}

function assertVoucherWrite(user) {
  if (!hasPermission(user, 'accounts.write')) {
    throw forbidden('You do not have permission to maintain vouchers.');
  }
}

async function assertUniqueVoucherNo(voucherNo, excludeId = null) {
  const normalized = normalizeVoucherNo(voucherNo);
  if (!normalized) return;
  const row = await getDb()
    .prepare(
      `SELECT id FROM account_movements
       WHERE lower(trim(voucher_no)) = lower(trim(?)) AND id <> ?`,
    )
    .get(normalized, excludeId || 0);
  if (row) {
    throw conflict('A voucher with this serial number already exists.', {
      voucher_no: 'Voucher serial number is already in use.',
    });
  }
}

export { nextVoucherNo };

function decorateVoucher(row) {
  if (!row) return null;
  return {
    id: row.id,
    voucher_no: row.voucher_no,
    transaction_date: row.transaction_date || String(row.created_at || '').slice(0, 10),
    account_id: row.account_id,
    account_code: row.account_code || row.account_code_snapshot || '',
    account_name: row.account_name || row.account_name_snapshot || '',
    direction: row.direction,
    amount: fromMinor(row.amount, 'money'),
    amount_minor: Number(row.amount),
    debit: row.direction === 'debit' ? fromMinor(row.amount, 'money') : 0,
    credit: row.direction === 'credit' ? fromMinor(row.amount, 'money') : 0,
    reference: row.source_ref || '',
    note: row.note || '',
    narration: row.note || '',
    status: row.status || 'posted',
    source: row.source,
    source_type: row.source_type || row.source || null,
    source_ref: row.source_ref || '',
    created_at: row.created_at,
    posted_at: row.posted_at || row.created_at,
    updated_at: row.updated_at || row.created_at,
    user_id: row.user_id,
    user_name: row.user_name || null,
    updated_by: row.updated_by || null,
    updated_by_name: row.updated_by_name || null,
    reversal_of_id: row.reversal_of_id ?? null,
  };
}

async function selectVoucher(whereSql, args) {
  const row = await getDb()
    .prepare(
      `SELECT m.*, a.code AS account_code, a.title AS account_name,
              u.full_name AS user_name, ub.full_name AS updated_by_name
       FROM account_movements m
       LEFT JOIN accounts a ON a.id = m.account_id
       LEFT JOIN users u ON u.id = m.user_id
       LEFT JOIN users ub ON ub.id = m.updated_by
       WHERE ${whereSql}`,
    )
    .get(...args);
  return decorateVoucher(row);
}

export async function getVoucher(identifier, user) {
  assertVoucherRead(user);
  const raw = String(identifier ?? '').trim();
  if (!raw) throw notFound('Voucher not found');
  let voucher;
  if (/^\d+$/.test(raw)) {
    voucher = await selectVoucher('m.id = ?', [Number(raw)]);
  }
  if (!voucher) {
    voucher = await selectVoucher(
      "lower(trim(COALESCE(m.voucher_no, ''))) = lower(trim(?))",
      [raw],
    );
  }
  if (!voucher) throw notFound('Voucher not found');
  return voucher;
}

export async function listVouchers(params = {}, user) {
  assertVoucherRead(user);
  const db = getDb();
  const where = ["m.voucher_no IS NOT NULL", "trim(m.voucher_no) <> ''"];
  const args = [];
  const q = String(params.q || '').trim();
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push(
      `(m.voucher_no LIKE ? ESCAPE '\\'
        OR COALESCE(m.note, '') LIKE ? ESCAPE '\\'
        OR COALESCE(m.source_ref, '') LIKE ? ESCAPE '\\'
        OR COALESCE(a.code, '') LIKE ? ESCAPE '\\'
        OR COALESCE(a.title, '') LIKE ? ESCAPE '\\')`,
    );
    args.push(like, like, like, like, like);
  }
  const from = params.from ? String(params.from).slice(0, 10) : null;
  const to = params.to ? String(params.to).slice(0, 10) : null;
  if (from) {
    where.push("COALESCE(NULLIF(m.transaction_date, ''), substr(m.created_at, 1, 10)) >= ?");
    args.push(from);
  }
  if (to) {
    where.push("COALESCE(NULLIF(m.transaction_date, ''), substr(m.created_at, 1, 10)) <= ?");
    args.push(to);
  }
  if (params.direction && ['debit', 'credit'].includes(params.direction)) {
    where.push('m.direction = ?');
    args.push(params.direction);
  }
  if (params.account_id) {
    const accountId = Number(params.account_id);
    if (Number.isFinite(accountId) && accountId > 0) {
      where.push('m.account_id = ?');
      args.push(accountId);
    }
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const pageSize = Math.min(200, Math.max(1, Number(params.pageSize) || 25));
  const requestedPage = Math.max(1, Number(params.page) || 1);
  const totalRow = await db
    .prepare(
      `SELECT COUNT(*) AS n
       FROM account_movements m
       LEFT JOIN accounts a ON a.id = m.account_id
       ${whereSql}`,
    )
    .get(...args);
  const total = totalRow.n;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, requestedPage);
  const rows = (
    await db
      .prepare(
        `SELECT m.*, a.code AS account_code, a.title AS account_name,
                u.full_name AS user_name, ub.full_name AS updated_by_name
         FROM account_movements m
         LEFT JOIN accounts a ON a.id = m.account_id
         LEFT JOIN users u ON u.id = m.user_id
         LEFT JOIN users ub ON ub.id = m.updated_by
         ${whereSql}
         ORDER BY COALESCE(NULLIF(m.transaction_date, ''), substr(m.created_at, 1, 10)) DESC,
                  m.id DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...args, pageSize, (page - 1) * pageSize)
  ).map(decorateVoucher);
  return { rows, total, page, pageSize, pages };
}

function parseVoucherPayload(payload, { existing = null } = {}) {
  const db = getDb();
  const errors = {};
  const accountId = Number(payload.account_id);
  if (!accountId) errors.account_id = 'Select an account.';
  const amount = toMinor(payload.amount, 'money');
  if (!Number.isFinite(amount) || amount <= 0) {
    errors.amount = 'Enter an amount greater than zero.';
  }
  const direction = String(payload.direction || '').trim();
  if (!['debit', 'credit'].includes(direction)) {
    errors.direction = 'Select debit or credit.';
  }
  let transactionDate = payload.transaction_date
    ? String(payload.transaction_date).slice(0, 10)
    : payload.date
      ? String(payload.date).slice(0, 10)
      : todayIso();
  if (!isValidDate(transactionDate)) {
    errors.transaction_date = 'Enter a valid voucher date.';
  }
  if (Object.keys(errors).length) {
    throw unprocessable('Please correct the highlighted fields.', errors);
  }
  return { accountId, amount, direction, transactionDate, db };
}

async function resolveAccount(accountId, existing) {
  const account = await getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(Number(accountId));
  if (!account) {
    throw unprocessable('Select a valid account.', { account_id: 'The selected account does not exist.' });
  }
  if (!account.active && Number(account.id) !== Number(existing?.account_id)) {
    throw unprocessable('This account is archived. Select an active account.', {
      account_id: 'The selected account is archived.',
    });
  }
  return account;
}

export async function createVoucher(payload = {}, user) {
  assertVoucherWrite(user);
  const { accountId, amount, direction, transactionDate } = parseVoucherPayload(payload);
  const account = await resolveAccount(accountId);
  let voucherNo = normalizeVoucherNo(payload.voucher_no ?? payload.serial_no);
  if (!voucherNo) voucherNo = await nextVoucherNo();
  await assertUniqueVoucherNo(voucherNo);
  const note = cleanText(payload.note ?? payload.narration);
  const reference = cleanText(payload.reference ?? payload.source_ref) || voucherNo;
  const at = nowIso();
  let movementId;
  await tx(async () => {
    movementId = await insertAccountMovement({
      accountId: account.id,
      amountMinor: amount,
      direction,
      source: 'manual',
      sourceType: 'manual',
      sourceRef: reference,
      note,
      transactionDate,
      userId: user.id,
      at,
      voucherNo,
      updatedAt: at,
      updatedBy: user.id,
    });
    await recordAudit({
      actor: user,
      entity: 'vouchers',
      recordId: voucherNo,
      action: 'voucher_created',
      after: {
        movement_id: movementId,
        voucher_no: voucherNo,
        account_id: account.id,
        account_code: account.code,
        account_name: account.title,
        direction,
        amount: fromMinor(amount, 'money'),
        transaction_date: transactionDate,
        reference,
        note,
      },
      reason: note,
    });
  });
  return getVoucher(movementId, user);
}

export async function updateVoucher(identifier, payload = {}, user) {
  assertVoucherWrite(user);
  const existing = await getVoucher(identifier, user);
  if (!existing.voucher_no) throw unprocessable('Only general vouchers can be edited here.');
  const { accountId, amount, direction, transactionDate } = parseVoucherPayload(payload, { existing });
  const account = await resolveAccount(accountId, existing);
  const voucherNo = normalizeVoucherNo(payload.voucher_no ?? payload.serial_no ?? existing.voucher_no);
  if (!voucherNo) {
    throw unprocessable('Enter a voucher serial number.', {
      voucher_no: 'Voucher serial number is required.',
    });
  }
  await assertUniqueVoucherNo(voucherNo, existing.id);
  const note = cleanText(payload.note ?? payload.narration);
  const reference = cleanText(payload.reference ?? payload.source_ref) || voucherNo;
  const at = nowIso();
  const db = getDb();
  await tx(async () => {
    await db
      .prepare(
        `UPDATE account_movements
         SET account_id = ?, amount = ?, direction = ?, transaction_date = ?, note = ?,
             source = 'manual', source_type = 'manual', source_ref = ?, voucher_no = ?,
             account_code_snapshot = ?, account_name_snapshot = ?,
             updated_at = ?, updated_by = ?
         WHERE id = ?`,
      )
      .run(
        account.id,
        Number(amount),
        direction,
        transactionDate,
        note,
        reference,
        voucherNo,
        account.code,
        account.title,
        at,
        user.id,
        existing.id,
      );
    await recordAudit({
      actor: user,
      entity: 'vouchers',
      recordId: voucherNo,
      action: 'voucher_updated',
      before: {
        id: existing.id,
        voucher_no: existing.voucher_no,
        account_id: existing.account_id,
        direction: existing.direction,
        amount: existing.amount,
        transaction_date: existing.transaction_date,
        reference: existing.reference,
        note: existing.note,
      },
      after: {
        id: existing.id,
        voucher_no: voucherNo,
        account_id: account.id,
        account_code: account.code,
        account_name: account.title,
        direction,
        amount: fromMinor(amount, 'money'),
        transaction_date: transactionDate,
        reference,
        note,
      },
      reason: note,
    });
  });
  return getVoucher(existing.id, user);
}
