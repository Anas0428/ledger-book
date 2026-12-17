import { getDb, nowIso, todayIso, tx } from '../db/database.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, notFound, unprocessable, conflict } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor, toMinor } from '../core/money.js';
import { isValidDate } from '../core/validation.js';

const DEBIT_NORMAL = new Set(['Asset', 'Expense']);

export function normalSide(classification) {
  return DEBIT_NORMAL.has(classification) ? 'debit' : 'credit';
}

export function assertAccountRead(user) {
  if (!hasPermission(user, 'accounts.read')) throw forbidden('You do not have permission to view accounts.');
}
export function assertAccountWrite(user) {
  if (!hasPermission(user, 'accounts.write')) throw forbidden('You do not have permission to maintain accounts.');
}

export function assertLedgerRead(user) {
  if (!hasPermission(user, 'ledger.read')) throw forbidden('You do not have permission to view the General Ledger.');
}

export function assertLedgerExport(user) {
  if (!hasPermission(user, 'ledger.export')) {
    throw forbidden('You do not have permission to export the General Ledger.');
  }
}

/**
 * Append one posted ledger entry. Every entry stores the account code and name
 * as they were when posted so historical references remain traceable.
 */
export async function insertAccountMovement({
  accountId,
  amountMinor,
  direction,
  source = 'manual',
  sourceType = null,
  sourceId = null,
  sourceRef = null,
  note = null,
  transactionDate = null,
  userId = null,
  at = nowIso(),
  reversalOfId = null,
  status = 'posted',
  voucherNo = null,
  updatedAt = null,
  updatedBy = null,
}) {
  const db = getDb();
  const account = await db.prepare('SELECT id, code, title FROM accounts WHERE id = ?').get(Number(accountId));
  if (!account) throw notFound('Account not found');
  const inserted = await db
    .prepare(
      `INSERT INTO account_movements
         (account_id, amount, direction, source, source_ref, note, user_id, created_at,
          transaction_date, status, reversal_of_id, source_type, source_id, posted_at,
          account_code_snapshot, account_name_snapshot, voucher_no, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .get(
      account.id,
      Number(amountMinor),
      direction,
      source,
      sourceRef,
      note,
      userId ?? null,
      at,
      transactionDate || String(at).slice(0, 10),
      status,
      reversalOfId ?? null,
      sourceType,
      sourceId ?? null,
      at,
      account.code,
      account.title,
      voucherNo || null,
      updatedAt || at,
      updatedBy ?? userId ?? null,
    );
  return Number(inserted.id);
}

export async function getAccount(id, user, params = {}) {
  assertAccountRead(user);
  const db = getDb();
  const accountId = Number(id);
  const pageSize = Math.min(200, Math.max(10, Number(params.pageSize) || 25));
  const requestedPage = Math.max(1, Number(params.page) || 1);
  const movementsSql = `SELECT m.*, u.full_name AS user_name FROM account_movements m
       LEFT JOIN users u ON u.id = m.user_id
       WHERE m.account_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?`;

  const [account, stats, initialMovements] = await Promise.all([
    db
      .prepare(
        `SELECT a.*, p.title AS parent_label FROM accounts a
         LEFT JOIN accounts p ON p.id = a.parent_id WHERE a.id = ?`,
      )
      .get(accountId),
    db
      .prepare(
        `SELECT COUNT(*) AS n,
                COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END), 0) AS debit,
                COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END), 0) AS credit
         FROM account_movements WHERE account_id = ?`,
      )
      .get(accountId),
    db.prepare(movementsSql).all(accountId, pageSize, (requestedPage - 1) * pageSize),
  ]);
  if (!account) throw notFound('Account not found');

  const totals = stats;
  const signed = DEBIT_NORMAL.has(account.classification)
    ? totals.debit - totals.credit
    : totals.credit - totals.debit;

  const total = stats.n;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, requestedPage);
  const rawMovements = page === requestedPage
    ? initialMovements
    : await db.prepare(movementsSql).all(accountId, pageSize, (page - 1) * pageSize);
  const movements = rawMovements.map((m) => ({
    ...m,
    amount: fromMinor(m.amount, 'money'),
    transaction_date: m.transaction_date || String(m.created_at).slice(0, 10),
    status: m.status || 'posted',
  }));

  return {
    account: {
      ...account,
      opening_balance: fromMinor(account.opening_balance, 'money'),
      active: Boolean(account.active),
      is_expense: Boolean(account.is_expense),
      is_shareholder: Boolean(account.is_shareholder),
    },
    totals: {
      debit: fromMinor(totals.debit, 'money'),
      credit: fromMinor(totals.credit, 'money'),
      balance: fromMinor(signed, 'money'),
      normal_side: normalSide(account.classification),
    },
    movements,
    total,
    page,
    pageSize,
    pages,
  };
}

export async function nextVoucherNo() {
  const rows = await getDb()
    .prepare(
      `SELECT voucher_no FROM account_movements
       WHERE voucher_no IS NOT NULL AND trim(voucher_no) <> ''`,
    )
    .all();
  let max = 0;
  for (const row of rows) {
    const match = /^GV-(\d+)$/i.exec(String(row.voucher_no).trim());
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `GV-${String(max + 1).padStart(6, '0')}`;
}

export async function addMovement(accountId, payload, user) {
  assertAccountWrite(user);
  const db = getDb();
  const account = await db.prepare('SELECT * FROM accounts WHERE id = ?').get(Number(accountId));
  if (!account) throw notFound('Account not found');
  if (!account.active) throw unprocessable('This account is archived. Restore it before posting movements.');
  const amount = toMinor(payload.amount, 'money');
  if (!Number.isFinite(amount) || amount <= 0) {
    throw unprocessable('Amount must be a positive number.', { amount: 'Enter an amount greater than zero.' });
  }
  const direction = payload.direction;
  if (!['debit', 'credit'].includes(direction)) {
    throw unprocessable('Select debit or credit.', { direction: 'Select debit or credit.' });
  }
  let transactionDate = payload.transaction_date ? String(payload.transaction_date).slice(0, 10) : null;
  if (transactionDate && !isValidDate(transactionDate)) {
    throw unprocessable('Enter a valid transaction date.', { transaction_date: 'Enter a valid date.' });
  }
  if (!transactionDate) transactionDate = todayIso();
  const note = String(payload.note || '').trim() || null;
  const source = String(payload.source || 'manual').trim() || 'manual';
  const sourceType = String(payload.source_type || source).trim() || 'manual';
  const sourceRef = String(payload.source_ref || '').trim() || null;
  let voucherNo = String(payload.voucher_no || '').trim() || null;
  if (!voucherNo && source === 'manual' && sourceType === 'manual') {
    voucherNo = await nextVoucherNo();
  }
  if (voucherNo) {
    const duplicate = await db
      .prepare('SELECT id FROM account_movements WHERE lower(trim(voucher_no)) = lower(trim(?))')
      .get(voucherNo);
    if (duplicate) {
      throw conflict('A voucher with this serial number already exists.', {
        voucher_no: 'Voucher serial number is already in use.',
      });
    }
  }
  const at = nowIso();
  await tx(async () => {
    const movementId = await insertAccountMovement({
      accountId: account.id,
      amountMinor: amount,
      direction,
      source,
      sourceType,
      sourceId: payload.source_id ? Number(payload.source_id) : null,
      sourceRef,
      note,
      transactionDate,
      userId: user.id,
      at,
      voucherNo,
    });
    await recordAudit({
      actor: user,
      entity: 'accounts',
      recordId: account.id,
      action: 'balance_movement',
      after: {
        movement_id: movementId,
        amount: fromMinor(amount, 'money'),
        direction,
        source,
        source_ref: sourceRef,
        voucher_no: voucherNo,
        transaction_date: transactionDate,
        note,
      },
      reason: note,
    });
  });
  return getAccount(account.id, user);
}

export async function reverseMovement(entryId, payload, user) {
  assertAccountWrite(user);
  const db = getDb();
  const entry = await db
    .prepare(
      `SELECT m.*, a.classification FROM account_movements m
       JOIN accounts a ON a.id = m.account_id WHERE m.id = ?`,
    )
    .get(Number(entryId));
  if (!entry) throw notFound('Ledger entry not found');
  if (entry.status === 'reversed') throw unprocessable('This ledger entry has already been reversed.');
  if (entry.reversal_of_id) {
    throw unprocessable('A reversal entry cannot be reversed again. Post an adjustment movement instead.');
  }
  const originType = entry.source_type || entry.source;
  if (['sale', 'purchase'].includes(originType)) {
    throw unprocessable(
      'Sales and purchase entries must be reversed by cancelling the transaction so both sides stay balanced.',
    );
  }
  const reason = String(payload?.reason || '').trim();
  if (reason.length < 3) {
    throw unprocessable('A reason is required to reverse a ledger entry.', {
      reason: 'Enter a reason of at least 3 characters.',
    });
  }
  let transactionDate = payload?.transaction_date ? String(payload.transaction_date).slice(0, 10) : todayIso();
  if (!isValidDate(transactionDate)) {
    throw unprocessable('Enter a valid reversal date.', { transaction_date: 'Enter a valid date.' });
  }
  const at = nowIso();
  let reversalId;
  await tx(async () => {
    await db.prepare("UPDATE account_movements SET status = 'reversed' WHERE id = ?").run(entry.id);
    reversalId = await insertAccountMovement({
      accountId: entry.account_id,
      amountMinor: entry.amount,
      direction: entry.direction === 'debit' ? 'credit' : 'debit',
      source: 'reversal',
      sourceType: entry.source_type || entry.source,
      sourceId: entry.source_id,
      sourceRef: entry.source_ref,
      note: `Reversal of entry #${entry.id}: ${reason}`,
      transactionDate,
      userId: user.id,
      at,
      reversalOfId: entry.id,
    });
    await recordAudit({
      actor: user,
      entity: 'accounts',
      recordId: entry.account_id,
      action: 'reversal',
      before: { entry_id: entry.id, status: 'posted' },
      after: {
        entry_id: entry.id,
        reversal_entry_id: reversalId,
        amount: fromMinor(entry.amount, 'money'),
        direction: entry.direction === 'debit' ? 'credit' : 'debit',
        transaction_date: transactionDate,
      },
      reason,
    });
  });
  return {
    ok: true,
    reversed_entry_id: entry.id,
    reversal_entry_id: reversalId,
    account_id: entry.account_id,
  };
}

export async function accountOpeningMovement(account, amountMinor, user, at = nowIso()) {
  if (!amountMinor) return;
  const direction = DEBIT_NORMAL.has(account.classification) ? 'debit' : 'credit';
  await insertAccountMovement({
    accountId: account.id,
    amountMinor,
    direction,
    source: 'opening',
    sourceType: 'opening',
    note: 'Opening balance',
    transactionDate: String(at).slice(0, 10),
    userId: user?.id ?? null,
    at,
  });
}

/** Record the difference when an opening balance is changed, keeping the ledger explainable. */
export async function adjustOpeningBalance(account, oldMinor, newMinor, user, at = nowIso()) {
  const delta = Number(newMinor || 0) - Number(oldMinor || 0);
  if (!delta) return;
  const debitNormal = DEBIT_NORMAL.has(account.classification);
  const direction = delta > 0 ? (debitNormal ? 'debit' : 'credit') : debitNormal ? 'credit' : 'debit';
  await insertAccountMovement({
    accountId: account.id,
    amountMinor: Math.abs(delta),
    direction,
    source: 'opening_adjustment',
    sourceType: 'opening_adjustment',
    note: 'Opening balance adjustment',
    transactionDate: String(at).slice(0, 10),
    userId: user?.id ?? null,
    at,
  });
}

export async function ensureSystemAccount(code, title, classification) {
  const db = getDb();
  let account = await db
    .prepare('SELECT * FROM accounts WHERE lower(trim(code)) = lower(trim(?))')
    .get(code);
  if (account) return account;
  const at = nowIso();
  const isExpense = classification === 'Expense' ? 1 : 0;
  await db
    .prepare(
      `INSERT INTO accounts (code, title, classification, is_expense, is_shareholder, opening_balance, active, created_at)
       VALUES (?, ?, ?, ?, 0, 0, 1, ?) ON CONFLICT DO NOTHING`,
    )
    .run(code, title, classification, isExpense, at);
  account = await db
    .prepare('SELECT * FROM accounts WHERE lower(trim(code)) = lower(trim(?))')
    .get(code);
  return account;
}
