import PDFDocument from 'pdfkit';
import { getDb } from '../db/database.js';
import { forbidden, notFound, unprocessable } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor } from '../core/money.js';
import { assertLedgerRead, assertLedgerExport, normalSide, reverseMovement } from './accountService.js';

const DEBIT_NORMAL = new Set(['Asset', 'Expense']);

function csvEscape(value) {
  let text = String(value ?? '');
  if (/^[=+@\t\r]/.test(text) || (/^-/.test(text) && !/^-?\d+(\.\d+)?$/.test(text))) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function normalBalance(classification, debit, credit) {
  return DEBIT_NORMAL.has(classification) ? debit - credit : credit - debit;
}

function sourceRoute(sourceType, sourceId) {
  if (!sourceId) return null;
  if (sourceType === 'sale') return `/sales/${sourceId}`;
  if (sourceType === 'purchase') return `/purchases/${sourceId}`;
  if (sourceType === 'stock_audit') return `/stock-audits/${sourceId}`;
  if (sourceType === 'accounts') return `/accounts/${sourceId}`;
  return null;
}

async function resolveAccounts(params) {
  const db = getDb();
  const byId = Number(params.account_id);
  if (byId) {
    const account = await db.prepare('SELECT * FROM accounts WHERE id = ?').get(byId);
    if (!account) throw notFound('Account not found');
    return [account];
  }
  const code = params.account_code ? String(params.account_code).trim() : null;
  if (code) {
    const account = await db
      .prepare('SELECT * FROM accounts WHERE lower(trim(code)) = lower(trim(?))')
      .get(code);
    if (!account) throw notFound('Account not found');
    return [account];
  }
  const from = params.account_from ? String(params.account_from).trim() : null;
  const to = params.account_to ? String(params.account_to).trim() : null;
  if (from || to) {
    const clauses = [];
    const args = [];
    if (from) {
      clauses.push("lower(trim(COALESCE(code, ''))) >= lower(trim(?))");
      args.push(from);
    }
    if (to) {
      clauses.push("lower(trim(COALESCE(code, ''))) <= lower(trim(?))");
      args.push(to);
    }
    const accounts = await db
      .prepare(
        `SELECT * FROM accounts
         WHERE ${clauses.join(' AND ')}
         ORDER BY lower(trim(COALESCE(code, ''))), id`,
      )
      .all(...args);
    return accounts;
  }
  return null; // all accounts
}

function parseFilters(params) {
  const from = params.from || params.date_from ? String(params.from || params.date_from).slice(0, 10) : null;
  const to = params.to || params.date_to ? String(params.to || params.date_to).slice(0, 10) : null;
  const q = String(params.q || '').trim();
  const status = params.status && ['posted', 'draft', 'reversed'].includes(params.status) ? params.status : null;
  const sourceType = params.source_type ? String(params.source_type).trim() : null;
  return { from, to, q, status, sourceType };
}

function buildWhere(accounts, filters) {
  const where = [];
  const args = [];
  if (accounts) {
    if (!accounts.length) return { where: ['1 = 0'], args };
    where.push(`m.account_id IN (${accounts.map(() => '?').join(', ')})`);
    args.push(...accounts.map((a) => a.id));
  }
  if (filters.from) {
    where.push("COALESCE(NULLIF(m.transaction_date, ''), substr(m.created_at, 1, 10)) >= ?");
    args.push(filters.from);
  }
  if (filters.to) {
    where.push("COALESCE(NULLIF(m.transaction_date, ''), substr(m.created_at, 1, 10)) <= ?");
    args.push(filters.to);
  }
  if (filters.status) {
    where.push("COALESCE(NULLIF(m.status, ''), 'posted') = ?");
    args.push(filters.status);
  }
  if (filters.sourceType) {
    // `source` carries cancel/reversal actions while `source_type` keeps the
    // originating document type, so match either when filtering by source.
    where.push("(COALESCE(NULLIF(m.source_type, ''), m.source) = ? OR m.source = ?)");
    args.push(filters.sourceType, filters.sourceType);
  }
  if (filters.q) {
    const like = `%${filters.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push(
      `(COALESCE(NULLIF(m.account_code_snapshot, ''), a.code, '') LIKE ? ESCAPE '\\'
        OR COALESCE(NULLIF(m.account_name_snapshot, ''), a.title, '') LIKE ? ESCAPE '\\'
        OR COALESCE(m.note, '') LIKE ? ESCAPE '\\'
        OR COALESCE(m.source_ref, '') LIKE ? ESCAPE '\\')`,
    );
    args.push(like, like, like, like);
  }
  return { where, args };
}

function sortExpression(sort) {
  switch (sort) {
    case 'account_code':
      return "lower(COALESCE(NULLIF(m.account_code_snapshot, ''), a.code, ''))";
    case 'account_name':
      return "lower(COALESCE(NULLIF(m.account_name_snapshot, ''), a.title, ''))";
    case 'narration':
      return "lower(COALESCE(m.note, ''))";
    case 'reference':
      return "lower(COALESCE(m.source_ref, ''))";
    case 'debit':
      return "CASE WHEN m.direction = 'debit' THEN m.amount ELSE 0 END";
    case 'credit':
      return "CASE WHEN m.direction = 'credit' THEN m.amount ELSE 0 END";
    case 'amount':
      return 'm.amount';
    case 'created_at':
    case 'posted_at':
      return 'm.created_at';
    case 'date':
    default:
      return "COALESCE(NULLIF(m.transaction_date, ''), substr(m.created_at, 1, 10))";
  }
}

function decorateEntry(row) {
  const debitMinor = row.direction === 'debit' ? Number(row.amount) : 0;
  const creditMinor = row.direction === 'credit' ? Number(row.amount) : 0;
  const accountCode = row.account_code_snapshot || row.current_account_code || '';
  const accountName = row.account_name_snapshot || row.current_account_name || '';
  const sourceType = row.source_type || row.source || null;
  return {
    id: row.id,
    transaction_date:
      row.transaction_date || String(row.created_at || '').slice(0, 10),
    account_id: row.account_id,
    account_code: accountCode,
    account_name: accountName,
    narration: row.note || '',
    reference: row.source_ref || '',
    debit: fromMinor(debitMinor, 'money'),
    credit: fromMinor(creditMinor, 'money'),
    debit_minor: debitMinor,
    credit_minor: creditMinor,
    status: row.status || 'posted',
    source: row.source,
    source_type: sourceType,
    source_id: row.source_id ?? null,
    source_route: sourceRoute(sourceType, row.source_id),
    posted_at: row.posted_at || row.created_at,
    created_at: row.created_at,
    user_id: row.user_id,
    user_name: row.user_name || null,
    reversal_of_id: row.reversal_of_id ?? null,
  };
}

async function computeSummaries(accounts, filters, where, args) {
  const db = getDb();
  const emptyScope = Boolean(accounts && accounts.length === 0);

  const allAccountsPromise = accounts
    ? Promise.resolve(accounts)
    : db.prepare("SELECT * FROM accounts ORDER BY lower(trim(COALESCE(code, ''))), id").all();

  let openingPromise = Promise.resolve([]);
  if (filters.from && !emptyScope) {
    openingPromise = accounts
      ? db
          .prepare(
            `SELECT account_id,
                    COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END), 0) AS debit,
                    COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END), 0) AS credit
             FROM account_movements
             WHERE account_id IN (${accounts.map(() => '?').join(', ')})
               AND COALESCE(NULLIF(transaction_date, ''), substr(created_at, 1, 10)) < ?
             GROUP BY account_id`,
          )
          .all(...accounts.map((a) => a.id), filters.from)
      : db
          .prepare(
            `SELECT account_id,
                    COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END), 0) AS debit,
                    COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END), 0) AS credit
             FROM account_movements
             WHERE COALESCE(NULLIF(transaction_date, ''), substr(created_at, 1, 10)) < ?
             GROUP BY account_id`,
          )
          .all(filters.from);
  }

  // Period debit/credit for the selected account(s), date and status filters.
  // `where` is built without the free-text join, so no account join is needed.
  const periodWhere = where.length ? where.join(' AND ') : '1 = 1';
  const periodPromise = emptyScope
    ? Promise.resolve([])
    : db
        .prepare(
          `SELECT m.account_id,
                  COALESCE(SUM(CASE WHEN m.direction = 'debit' THEN m.amount ELSE 0 END), 0) AS debit,
                  COALESCE(SUM(CASE WHEN m.direction = 'credit' THEN m.amount ELSE 0 END), 0) AS credit
           FROM account_movements m
           WHERE ${periodWhere}
           GROUP BY m.account_id`,
        )
        .all(...args);

  const [allAccountsRows, openingRows, periodRows] = await Promise.all([
    allAccountsPromise,
    openingPromise,
    periodPromise,
  ]);
  const scopeAccounts = accounts || allAccountsRows;
  const summaryByAccount = new Map(
    scopeAccounts.map((a) => [
      Number(a.id),
      {
        id: a.id,
        code: a.code || '',
        title: a.title,
        classification: a.classification,
        active: Boolean(a.active),
        opening_balance: 0,
        debit: 0,
        credit: 0,
        closing_balance: 0,
        normal_side: normalSide(a.classification),
      },
    ]),
  );

  if (scopeAccounts.length) {
    if (filters.from) {
      for (const row of openingRows) {
        const summary = summaryByAccount.get(Number(row.account_id));
        if (!summary) continue;
        const rawMinor = normalBalance(summary.classification, Number(row.debit), Number(row.credit));
        summary.opening_balance = fromMinor(rawMinor, 'money');
        summary.opening_balance_minor = rawMinor;
      }
    } else {
      for (const summary of summaryByAccount.values()) summary.opening_balance_minor = 0;
    }

    for (const row of periodRows) {
      const summary = summaryByAccount.get(Number(row.account_id));
      if (!summary) continue;
      summary.debit = fromMinor(Number(row.debit), 'money');
      summary.credit = fromMinor(Number(row.credit), 'money');
      summary.debit_minor = Number(row.debit);
      summary.credit_minor = Number(row.credit);
    }
  }

  let openingMinorTotal = 0;
  let debitMinorTotal = 0;
  let creditMinorTotal = 0;
  let closingMinorTotal = 0;
  for (const summary of summaryByAccount.values()) {
    const openingMinor = summary.opening_balance_minor || 0;
    const debitMinor = summary.debit_minor || 0;
    const creditMinor = summary.credit_minor || 0;
    const closingMinor = openingMinor + normalBalance(summary.classification, debitMinor, creditMinor);
    summary.closing_balance = fromMinor(closingMinor, 'money');
    openingMinorTotal += openingMinor;
    debitMinorTotal += debitMinor;
    creditMinorTotal += creditMinor;
    closingMinorTotal += closingMinor;
  }

  return {
    summaries: [...summaryByAccount.values()].map((s) => {
      delete s.opening_balance_minor;
      delete s.debit_minor;
      delete s.credit_minor;
      delete s._closingMinor;
      return s;
    }),
    totals: {
      opening_balance: fromMinor(openingMinorTotal, 'money'),
      debit: fromMinor(debitMinorTotal, 'money'),
      credit: fromMinor(creditMinorTotal, 'money'),
      closing_balance: fromMinor(closingMinorTotal, 'money'),
    },
  };
}

async function queryEntries(params, { paginate = true } = {}) {
  const db = getDb();
  const accounts = await resolveAccounts(params);
  const filters = parseFilters(params);
  const { where, args } = buildWhere(accounts, filters);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const countJoinSql = filters.q ? 'LEFT JOIN accounts a ON a.id = m.account_id' : '';
  const countPromise = db
    .prepare(
      `SELECT COUNT(*) AS n
       FROM account_movements m
       ${countJoinSql}
       ${whereSql}`,
    )
    .get(...args);

  const sortable = [
    'date',
    'account_code',
    'account_name',
    'narration',
    'reference',
    'debit',
    'credit',
    'amount',
    'created_at',
    'posted_at',
  ];
  const sort = sortable.includes(params.sort) ? params.sort : 'date';
  const dir = String(params.dir || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  const orderSql = `${sortExpression(sort)} ${dir}, m.id ${dir}`;

  // Page size/page are needed to build the row query; the first attempt uses
  // the requested page and is refetched only when the requested page exceeds
  // the real page count (keeps the common path to a single round of queries).
  const pageSize = Math.min(200, Math.max(5, Number(params.pageSize) || 25));
  const requestedPage = Math.max(1, Number(params.page) || 1);

  // Summaries for opening/period/closing totals are built from the selected
  // account/date/status/search scope.
  const summaryAccounts = accounts;
  const summaryWhere = buildWhere(summaryAccounts, {
    ...filters,
    // Opening/closing and period totals should reflect account/date/status/source
    // filters; free-text search only narrows the displayed rows.
    q: null,
  });
  const summariesPromise = computeSummaries(
    summaryAccounts,
    filters,
    summaryWhere.where,
    summaryWhere.args,
  );

  const rowsSql = `SELECT m.*, a.code AS current_account_code, a.title AS current_account_name, u.full_name AS user_name
             FROM account_movements m
             LEFT JOIN accounts a ON a.id = m.account_id
             LEFT JOIN users u ON u.id = m.user_id
             ${whereSql}
             ORDER BY ${orderSql}`;

  const [totalRow, summaries, initialRows] = await Promise.all([
    countPromise,
    summariesPromise,
    paginate
      ? db.prepare(`${rowsSql} LIMIT ? OFFSET ?`).all(...args, pageSize, (requestedPage - 1) * pageSize)
      : db.prepare(rowsSql).all(...args),
  ]);
  const total = totalRow.n;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, requestedPage);
  const rawRows =
    paginate && page !== requestedPage
      ? await db.prepare(`${rowsSql} LIMIT ? OFFSET ?`).all(...args, pageSize, (page - 1) * pageSize)
      : initialRows;
  const rows = rawRows.map(decorateEntry);

  return {
    entries: rows,
    total,
    page: paginate ? page : 1,
    pageSize: paginate ? pageSize : Math.max(1, rows.length),
    pages: paginate ? pages : 1,
    sort,
    dir: dir.toLowerCase(),
    totals: summaries.totals,
    account_summaries: summaries.summaries,
    filters: {
      account_id: accounts?.length === 1 ? accounts[0].id : null,
      account_from: params.account_from || null,
      account_to: params.account_to || null,
      from: filters.from,
      to: filters.to,
      q: filters.q || null,
      status: filters.status,
      source_type: filters.sourceType,
    },
  };
}

export async function listLedger(params, user) {
  assertLedgerRead(user);
  const result = await queryEntries(params);
  result.permissions = { export: hasPermission(user, 'ledger.export') };
  return result;
}

export async function ledgerAccounts(user) {
  assertLedgerRead(user);
  const rows = await getDb()
    .prepare(
      `SELECT id, code, title, classification, parent_id, active, is_expense
       FROM accounts ORDER BY lower(trim(COALESCE(code, ''))), id`,
    )
    .all();
  return rows.map((row) => ({ ...row, active: Boolean(row.active), is_expense: Boolean(row.is_expense) }));
}

export async function exportLedger(params, user, format = 'csv') {
  assertLedgerExport(user);
  const result = await queryEntries({ ...params, page: 1, pageSize: 200 }, { paginate: false });
  const rows = result.entries;
  const currency = (
    await getDb().prepare('SELECT currency FROM company_profile WHERE id = 1').get()
  )?.currency || 'PKR';
  if (format === 'csv') {
    const headers = [
      'Date',
      'Account Code',
      'Account Name',
      'Narration',
      'Reference',
      'Debit',
      'Credit',
      'Status',
      'Source',
      'Posted At',
      'Posted By',
    ];
    const lines = [headers.map(csvEscape).join(',')];
    for (const row of rows) {
      lines.push(
        [
          row.transaction_date,
          row.account_code,
          row.account_name,
          row.narration,
          row.reference,
          row.debit ? Number(row.debit).toFixed(2) : '',
          row.credit ? Number(row.credit).toFixed(2) : '',
          row.status,
          row.source_type || row.source || '',
          row.posted_at || '',
          row.user_name || '',
        ]
          .map(csvEscape)
          .join(','),
      );
    }
    return {
      buffer: Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8'),
      filename: 'general-ledger.csv',
      contentType: 'text/csv; charset=utf-8',
      count: rows.length,
    };
  }
  if (format !== 'pdf') throw unprocessable('Export format must be csv or pdf.');

  const pdf = await buildLedgerPdf(rows, result, currency);
  return {
    buffer: pdf,
    filename: 'general-ledger.pdf',
    contentType: 'application/pdf',
    count: rows.length,
  };
}

function amountText(value) {
  return Number(value || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function buildLedgerPdf(rows, result, currency) {
  return new Promise(async (resolve, reject) => {
    try {
      const db = getDb();
      const company = await db.prepare('SELECT * FROM company_profile WHERE id = 1').get();
      const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, bufferPages: true });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const startX = 30;
      const pageWidth = doc.page.width - 60;
      const columns = [
        { key: 'transaction_date', label: 'Date', width: 58, align: 'left' },
        { key: 'account_code', label: 'Code', width: 55, align: 'left' },
        { key: 'account_name', label: 'Account', width: 125, align: 'left' },
        { key: 'narration', label: 'Narration', width: 0, align: 'left' },
        { key: 'reference', label: 'Reference', width: 80, align: 'left' },
        { key: 'debit', label: 'Debit', width: 72, align: 'right' },
        { key: 'credit', label: 'Credit', width: 72, align: 'right' },
      ];
      const fixed = columns.reduce((sum, c) => sum + c.width, 0);
      columns[3].width = Math.max(140, pageWidth - fixed);
      const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
      const colX = [];
      let cursor = startX;
      for (const col of columns) {
        colX.push(cursor);
        cursor += col.width;
      }

      const drawTitle = (continued = false) => {
        if (!continued) {
          doc.font('Helvetica-Bold').fontSize(15).fillColor('#111827');
          doc.text(company?.name || 'Ledger Book', startX, 30, { width: pageWidth });
          doc.font('Helvetica-Bold').fontSize(11).fillColor('#374151');
          doc.text('General Ledger', startX, doc.y + 2, { width: pageWidth });
        } else {
          doc.font('Helvetica-Bold').fontSize(10).fillColor('#374151');
          doc.text('General Ledger (continued)', startX, 30, { width: pageWidth });
        }
        const f = result.filters || {};
        const scopeParts = [];
        if (f.from || f.to) scopeParts.push(`${f.from || 'start'} to ${f.to || 'today'}`);
        if (f.status) scopeParts.push(`status: ${f.status}`);
        if (result.account_summaries?.length === 1) {
          const a = result.account_summaries[0];
          scopeParts.push(`account: ${a.code ? `${a.code} - ` : ''}${a.title}`);
        } else if (result.account_summaries?.length) {
          scopeParts.push(`${result.account_summaries.length} account(s) selected`);
        }
        doc.font('Helvetica').fontSize(8).fillColor('#6b7280');
        doc.text(scopeParts.join(' | ') || 'All accounts and dates', startX, doc.y + 2, { width: pageWidth });
        return doc.y + 8;
      };

      const drawHeaderRow = (y) => {
        doc.rect(startX, y, tableWidth, 20).fill('#1f2937');
        doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff');
        columns.forEach((col, i) => {
          doc.text(col.label, colX[i] + 4, y + 6, {
            width: col.width - 8,
            align: col.align,
            lineBreak: false,
            ellipsis: true,
          });
        });
        return y + 20;
      };

      let y = drawTitle();
      y = drawHeaderRow(y);
      const bottomLimit = doc.page.height - 48;

      rows.forEach((row, index) => {
        const values = {
          transaction_date: row.transaction_date || '',
          account_code: row.account_code || '',
          account_name: row.account_name || '',
          narration: row.narration || '',
          reference: row.reference || '',
          debit: row.debit ? amountText(row.debit) : '',
          credit: row.credit ? amountText(row.credit) : '',
        };
        doc.font('Helvetica').fontSize(8);
        const heights = columns.map((col) =>
          doc.heightOfString(String(values[col.key] ?? ''), { width: col.width - 8 }),
        );
        const rowHeight = Math.max(14, ...heights) + 5;
        if (y + rowHeight > bottomLimit) {
          doc.addPage();
          y = drawTitle(true);
          y = drawHeaderRow(y);
        }
        if (index % 2 === 0) doc.rect(startX, y, tableWidth, rowHeight).fill('#f3f4f6');
        columns.forEach((col, i) => {
          doc.font('Helvetica').fontSize(8).fillColor('#111827');
          doc.text(String(values[col.key] ?? ''), colX[i] + 4, y + 3, {
            width: col.width - 8,
            align: col.align,
          });
        });
        doc
          .moveTo(startX, y + rowHeight)
          .lineTo(startX + tableWidth, y + rowHeight)
          .lineWidth(0.4)
          .strokeColor('#e5e7eb')
          .stroke();
        y += rowHeight;
      });

      if (!rows.length) {
        doc.font('Helvetica').fontSize(9).fillColor('#6b7280').text('No ledger entries matched the selected filters.', startX, y + 10);
        y += 26;
      }

      if (y + 56 > bottomLimit) {
        doc.addPage();
        y = 30;
      }
      y += 8;
      doc.moveTo(startX, y).lineTo(startX + tableWidth, y).lineWidth(0.8).strokeColor('#9ca3af').stroke();
      y += 6;
      doc.font('Helvetica').fontSize(9).fillColor('#374151');
      const totalsRows = [
        ['Opening balance', result.totals.opening_balance],
        ['Period debit total', result.totals.debit],
        ['Period credit total', result.totals.credit],
        ['Closing balance', result.totals.closing_balance],
      ];
      for (const [label, value] of totalsRows) {
        doc.text(label, startX, y, { width: 140 });
        doc.text(`${currency} ${amountText(value)}`, startX + 140, y, { width: 120, align: 'right' });
        y += 13;
      }

      const range = doc.bufferedPageRange();
      for (let i = 0; i < range.count; i += 1) {
        doc.switchToPage(range.start + i);
        doc.font('Helvetica').fontSize(7).fillColor('#6b7280');
        doc.text(
          `Generated ${new Date().toLocaleString('en-PK')} - ${rows.length} entries`,
          startX,
          doc.page.height - 24,
          { width: pageWidth - 60, lineBreak: false },
        );
        doc.text(`Page ${i + 1} of ${range.count}`, doc.page.width - 30 - 60, doc.page.height - 24, {
          width: 60,
          align: 'right',
          lineBreak: false,
        });
      }
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

export async function reverseLedgerEntry(entryId, payload, user) {
  return reverseMovement(entryId, payload, user);
}
