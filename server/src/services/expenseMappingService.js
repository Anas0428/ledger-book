import { getDb, nowIso, tx } from '../db/database.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, notFound, unprocessable, conflict } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';

function assertRead(user) {
  if (!hasPermission(user, 'accounts.read')) {
    throw forbidden('You do not have permission to view expense account mappings.');
  }
}
function assertWrite(user) {
  if (!hasPermission(user, 'accounts.write')) {
    throw forbidden('You do not have permission to manage expense account mappings.');
  }
}

const DEFAULT_EXPENSE_TYPES = [
  'Rent',
  'Utilities',
  'Salaries & Wages',
  'Transport & Fuel',
  'Marketing & Advertising',
  'Office Supplies',
  'Repairs & Maintenance',
  'Professional Fees',
  'Bank Charges',
  'Miscellaneous Expense',
];

function mapRow(row) {
  return {
    ...row,
    active: Boolean(row.active),
    duplicate: false,
  };
}

export async function listExpenseMappings(params = {}, user) {
  assertRead(user);
  const db = getDb();
  const includeArchived =
    params.include_archived === '1' || params.include_archived === 'true' || params.include_archived === true;
  const where = [];
  const args = [];
  if (!includeArchived) where.push('m.active = 1');
  const q = String(params.q || '').trim();
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push(
      `(m.expense_type LIKE ? ESCAPE '\\' OR a.code LIKE ? ESCAPE '\\' OR a.title LIKE ? ESCAPE '\\')`,
    );
    args.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = (
    await db
      .prepare(
        `SELECT m.*, a.code AS account_code, a.title AS account_name, a.classification AS account_classification,
                a.active AS account_active, u.full_name AS created_by_name
         FROM expense_account_mappings m
         JOIN accounts a ON a.id = m.account_id
         LEFT JOIN users u ON u.id = m.created_by
         ${whereSql}
         ORDER BY lower(m.expense_type), lower(COALESCE(a.code, '')), m.id`,
      )
      .all(...args)
  ).map(mapRow);

  const seen = new Map();
  for (const row of rows) {
    const key = `${String(row.expense_type).trim().toLowerCase()}|${row.account_id}`;
    if (seen.has(key)) {
      row.duplicate = true;
      seen.get(key).duplicate = true;
    } else {
      seen.set(key, row);
    }
  }

  const expenseTypes = (
    await db
      .prepare(
        `SELECT expense_type FROM expense_account_mappings
         WHERE active = 1 GROUP BY expense_type ORDER BY lower(expense_type)`,

      )
      .all()
  ).map((r) => r.expense_type);
  const mergedTypes = [...new Set([...expenseTypes, ...DEFAULT_EXPENSE_TYPES])].sort((a, b) =>
    a.localeCompare(b),
  );

  const expenseAccounts = (
    await db
      .prepare(
        `SELECT id, code, title FROM accounts
         WHERE active = 1 AND (is_expense = 1 OR classification = 'Expense')
         ORDER BY lower(trim(COALESCE(code, ''))), lower(title)`,
      )
      .all()
  );

  return {
    rows,
    total: rows.length,
    expense_types: mergedTypes,
    accounts: expenseAccounts,
    permissions: {
      write: hasPermission(user, 'accounts.write'),
      allow_duplicate: user.role === 'admin',
    },
  };
}

async function resolveExpenseAccount(payload, errors) {
  const db = getDb();
  let account = null;
  if (payload.account_id !== undefined && payload.account_id !== null && payload.account_id !== '') {
    const id = Number(payload.account_id);
    if (!id) errors.account_id = 'Select an expense account.';
    else account = await db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  } else {
    const codeOrTitle = String(payload.account_code ?? payload.account ?? payload.value ?? '').trim();
    if (!codeOrTitle) {
      errors.account_id = 'Select or enter an expense account.';
    } else {
      account = await db
        .prepare(
          `SELECT * FROM accounts
           WHERE lower(trim(COALESCE(code, ''))) = lower(trim(?))
              OR lower(trim(title)) = lower(trim(?))
           ORDER BY active DESC, id LIMIT 1`,
        )
        .get(codeOrTitle, codeOrTitle);
    }
  }
  if (!account) {
    if (!errors.account_id) errors.account_id = 'The selected account does not exist in the Chart of Accounts.';
    return null;
  }
  if (!account.active) {
    errors.account_id = 'The selected account is archived. Activate it before mapping.';
    return null;
  }
  if (!account.is_expense && account.classification !== 'Expense') {
    errors.account_id = 'The selected account is not an expense account.';
    return null;
  }
  return account;
}

async function validateMappingPayload(payload, user, existingId = null) {
  assertWrite(user);
  const db = getDb();
  const errors = {};
  const expenseType = String(payload.expense_type ?? payload.expenseType ?? '').trim();
  if (!expenseType) errors.expense_type = 'Select or enter an expense type.';
  else if (expenseType.length > 120) errors.expense_type = 'Use 120 characters or fewer.';

  const account = await resolveExpenseAccount(payload, errors);
  if (Object.keys(errors).length) throw unprocessable('Please correct the highlighted fields.', errors);

  const duplicate = await db
    .prepare(
      `SELECT id, active FROM expense_account_mappings
       WHERE lower(trim(expense_type)) = lower(trim(?)) AND account_id = ? AND id <> ?`,
    )
    .get(expenseType, account.id, existingId || 0);
  if (duplicate) {
    const permitted =
      (payload.allow_duplicate === true || payload.allow_duplicate === 1 || payload.allow_duplicate === '1') &&
      user.role === 'admin';
    if (!permitted) {
      if (payload.allow_duplicate && user.role !== 'admin') {
        throw forbidden('Only an administrator may permit duplicate expense account mappings.');
      }
      throw conflict('This expense type is already mapped to the selected account.', {
        account_id: 'A mapping for this expense type and account already exists.',
      });
    }
  }
  return { expenseType, account };
}

export async function createExpenseMapping(payload = {}, user) {
  assertWrite(user);
  const { expenseType, account } = await validateMappingPayload(payload, user);
  const at = nowIso();
  let id;
  await tx(async () => {
    id = Number(
      (
        await getDb()
          .prepare(
            `INSERT INTO expense_account_mappings
               (expense_type, account_id, active, created_by, created_at, updated_by, updated_at)
             VALUES (?, ?, 1, ?, ?, ?, ?) RETURNING id`,
          )
          .get(expenseType, account.id, user.id, at, user.id, at)
      ).id,
    );
    await recordAudit({
      actor: user,
      entity: 'expense_account_mappings',
      recordId: id,
      action: 'create',
      after: {
        expense_type: expenseType,
        account_id: account.id,
        account_code: account.code,
        account_name: account.title,
        allow_duplicate: Boolean(payload.allow_duplicate),
      },
    });
  });
  return getExpenseMapping(id, user);
}

export async function getExpenseMapping(id, user) {
  assertRead(user);
  const row = await getDb()
    .prepare(
      `SELECT m.*, a.code AS account_code, a.title AS account_name, u.full_name AS created_by_name
       FROM expense_account_mappings m
       JOIN accounts a ON a.id = m.account_id
       LEFT JOIN users u ON u.id = m.created_by
       WHERE m.id = ?`,
    )
    .get(Number(id));
  if (!row) throw notFound('Expense account mapping not found');
  return mapRow(row);
}

export async function updateExpenseMapping(id, payload = {}, user) {
  assertWrite(user);
  const db = getDb();
  const before = await db.prepare('SELECT * FROM expense_account_mappings WHERE id = ?').get(Number(id));
  if (!before) throw notFound('Expense account mapping not found');
  const merged = {
    expense_type: payload.expense_type ?? before.expense_type,
    allow_duplicate: payload.allow_duplicate,
  };
  if (payload.account_id !== undefined) merged.account_id = payload.account_id;
  else if (payload.account_code !== undefined) merged.account_code = payload.account_code;
  else if (payload.account !== undefined) merged.account = payload.account;
  else if (payload.value !== undefined) merged.value = payload.value;
  else merged.account_id = before.account_id;
  const { expenseType, account } = await validateMappingPayload(merged, user, before.id);
  const at = nowIso();
  await tx(async () => {
    await db
      .prepare(
        `UPDATE expense_account_mappings
         SET expense_type = ?, account_id = ?, updated_by = ?, updated_at = ?, active = ?
         WHERE id = ?`,
      )
      .run(
        expenseType,
        account.id,
        user.id,
        at,
        payload.active === undefined ? before.active : payload.active ? 1 : 0,
        before.id,
      );
    await recordAudit({
      actor: user,
      entity: 'expense_account_mappings',
      recordId: before.id,
      action: 'update',
      before,
      after: { expense_type: expenseType, account_id: account.id, active: payload.active ?? Boolean(before.active) },
    });
  });
  return getExpenseMapping(before.id, user);
}

export async function archiveExpenseMapping(id, user, restore = false) {
  assertWrite(user);
  const before = await getDb().prepare('SELECT * FROM expense_account_mappings WHERE id = ?').get(Number(id));
  if (!before) throw notFound('Expense account mapping not found');
  const at = nowIso();
  await tx(async () => {
    await getDb()
      .prepare('UPDATE expense_account_mappings SET active = ?, updated_by = ?, updated_at = ? WHERE id = ?')
      .run(restore ? 1 : 0, user.id, at, before.id);
    await recordAudit({
      actor: user,
      entity: 'expense_account_mappings',
      recordId: before.id,
      action: restore ? 'restore' : 'archive',
      before: { active: Boolean(before.active) },
      after: { active: restore },
    });
  });
  return getExpenseMapping(before.id, user);
}
