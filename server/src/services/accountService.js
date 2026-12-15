import { getDb, nowIso, tx } from '../db/database.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, notFound, unprocessable } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor, toMinor } from '../core/money.js';

const DEBIT_NORMAL = new Set(['Asset', 'Expense']);

export function assertAccountRead(user) {
  if (!hasPermission(user, 'accounts.read')) throw forbidden('You do not have permission to view accounts.');
}
export function assertAccountWrite(user) {
  if (!hasPermission(user, 'accounts.write')) throw forbidden('You do not have permission to maintain accounts.');
}

export async function getAccount(id, user, params = {}) {
  assertAccountRead(user);
  const db = getDb();
  const account = await db
    .prepare(
      `SELECT a.*, p.title AS parent_label FROM accounts a
       LEFT JOIN accounts p ON p.id = a.parent_id WHERE a.id = ?`,
    )
    .get(Number(id));
  if (!account) throw notFound('Account not found');

  const totals = await db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END), 0) AS debit,
         COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END), 0) AS credit
       FROM account_movements WHERE account_id = ?`,
    )
    .get(account.id);
  const signed = DEBIT_NORMAL.has(account.classification)
    ? totals.debit - totals.credit
    : totals.credit - totals.debit;

  const pageSize = Math.min(200, Math.max(10, Number(params.pageSize) || 25));
  const total = (await db.prepare('SELECT COUNT(*) AS n FROM account_movements WHERE account_id = ?').get(account.id)).n;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number(params.page) || 1));
  const movements = (await db
    .prepare(
      `SELECT m.*, u.full_name AS user_name FROM account_movements m
       LEFT JOIN users u ON u.id = m.user_id
       WHERE m.account_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?`,
    )
    .all(account.id, pageSize, (page - 1) * pageSize))
    .map((m) => ({ ...m, amount: fromMinor(m.amount, 'money') }));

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
      normal_side: DEBIT_NORMAL.has(account.classification) ? 'debit' : 'credit',
    },
    movements,
    total,
    page,
    pageSize,
    pages,
  };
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
  const note = String(payload.note || '').trim() || null;
  const source = String(payload.source || 'manual').trim() || 'manual';
  const sourceRef = String(payload.source_ref || '').trim() || null;
  const at = nowIso();
  await tx(async () => {
    await db.prepare(
      `INSERT INTO account_movements (account_id, amount, direction, source, source_ref, note, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(account.id, amount, direction, source, sourceRef, note, user.id, at);
    await recordAudit({
      actor: user,
      entity: 'accounts',
      recordId: account.id,
      action: 'balance_movement',
      after: { amount: fromMinor(amount, 'money'), direction, source, source_ref: sourceRef, note },
      reason: note,
    });
  });
  return getAccount(account.id, user);
}

export async function accountOpeningMovement(account, amountMinor, user, at = nowIso()) {
  if (!amountMinor) return;
  const direction = DEBIT_NORMAL.has(account.classification) ? 'debit' : 'credit';
  const db = getDb();
  await db.prepare(
    `INSERT INTO account_movements (account_id, amount, direction, source, source_ref, note, user_id, created_at)
     VALUES (?, ?, ?, 'opening', NULL, 'Opening balance', ?, ?)`,
  ).run(account.id, amountMinor, direction, user.id, at);
}

/** Record the difference when an opening balance is changed, keeping the ledger explainable. */
export async function adjustOpeningBalance(account, oldMinor, newMinor, user, at = nowIso()) {
  const delta = Number(newMinor || 0) - Number(oldMinor || 0);
  if (!delta) return;
  const debitNormal = DEBIT_NORMAL.has(account.classification);
  const direction = delta > 0 ? (debitNormal ? 'debit' : 'credit') : debitNormal ? 'credit' : 'debit';
  await getDb()
    .prepare(
      `INSERT INTO account_movements (account_id, amount, direction, source, source_ref, note, user_id, created_at)
       VALUES (?, ?, ?, 'opening_adjustment', NULL, 'Opening balance adjustment', ?, ?)`,
    )
    .run(account.id, Math.abs(delta), direction, user.id, at);
}
