import PDFDocument from 'pdfkit';
import { getDb } from '../db/database.js';
import { forbidden, notFound, unprocessable } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor } from '../core/money.js';
import { assertLedgerRead, assertLedgerExport, normalSide, reverseMovement } from './accountService.js';
import {
  t as tr,
  resolveLanguage,
  registerPdfFonts,
  pdfFont,
  formatLocale,
  isRtl,
  flipAlign,
  normalizeLanguage,
  statusDisplay,
} from '../i18n/index.js';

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
  const voucherNo = String(params.voucher_no || '').trim() || null;
  return { from, to, q, status, sourceType, voucherNo };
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
  if (filters.voucherNo) {
    where.push("lower(trim(COALESCE(m.voucher_no, ''))) = lower(trim(?))");
    args.push(filters.voucherNo);
  }
  if (filters.q) {
    const like = `%${filters.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push(
      `(COALESCE(NULLIF(m.account_code_snapshot, ''), a.code, '') LIKE ? ESCAPE '\\'
        OR COALESCE(NULLIF(m.account_name_snapshot, ''), a.title, '') LIKE ? ESCAPE '\\'
        OR COALESCE(m.note, '') LIKE ? ESCAPE '\\'
        OR COALESCE(m.source_ref, '') LIKE ? ESCAPE '\\'
        OR COALESCE(m.voucher_no, '') LIKE ? ESCAPE '\\')`,
    );
    args.push(like, like, like, like, like);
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
    case 'voucher_no':
      return "lower(COALESCE(m.voucher_no, ''))";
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
    voucher_no: row.voucher_no || '',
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
    updated_at: row.updated_at || null,
    user_id: row.user_id,
    user_name: row.user_name || null,
    updated_by: row.updated_by ?? null,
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
    'voucher_no',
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
      voucher_no: filters.voucherNo,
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
  const lang = resolveLanguage({ query: params });
  const result = await queryEntries({ ...params, page: 1, pageSize: 200 }, { paginate: false });
  const rows = result.entries;
  const currency = (
    await getDb().prepare('SELECT currency FROM company_profile WHERE id = 1').get()
  )?.currency || 'PKR';
  if (format === 'csv') {
    const headers = [
      'date',
      'accountCode',
      'accountName',
      'narration',
      'reference',
      'debit',
      'credit',
      'voucherNo',
      'status',
      'source',
      'postedAt',
      'postedBy',
    ].map((key) => tr(lang, key));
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
          row.voucher_no || '',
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

  const pdf = await buildLedgerPdf(rows, result, currency, lang);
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

function preparePdfColumns(baseColumns, lang, startX) {
  const rtl = isRtl(lang);
  const columns = rtl
    ? [...baseColumns].reverse().map((col) => ({ ...col, align: flipAlign(col.align) }))
    : baseColumns;
  const colX = [];
  let cursor = startX;
  for (const col of columns) {
    colX.push(cursor);
    cursor += col.width;
  }
  const tableWidth = cursor - startX;
  return { columns, colX, tableWidth, rtl };
}

function buildLedgerPdf(rows, result, currency, lang = 'en') {
  const language = normalizeLanguage(lang);
  return (async () => {
    const db = getDb();
    const company = await db.prepare('SELECT * FROM company_profile WHERE id = 1').get();
    const PAGE_WIDTH = 841.89;
    const MARGIN = 30;
    const pageWidth = PAGE_WIDTH - MARGIN * 2;
    const startX = MARGIN;
    const font = (bold) => pdfFont(language, bold);
    const baseColumns = [
      { key: 'transaction_date', labelKey: 'date', width: 58, align: 'left' },
      { key: 'account_code', labelKey: 'accountCode', width: 55, align: 'left' },
      { key: 'account_name', labelKey: 'accountName', width: 125, align: 'left' },
      { key: 'narration', labelKey: 'narration', width: 0, align: 'left' },
      { key: 'reference', labelKey: 'reference', width: 80, align: 'left' },
      { key: 'debit', labelKey: 'debit', width: 72, align: 'right' },
      { key: 'credit', labelKey: 'credit', width: 72, align: 'right' },
    ];
    const fixed = baseColumns.reduce((sum, c) => sum + c.width, 0);
    baseColumns[3].width = Math.max(140, pageWidth - fixed);
    const { columns, colX, tableWidth, rtl } = preparePdfColumns(baseColumns, language, startX);
    const textAlign = rtl ? 'right' : 'left';
    const align = (value) => (rtl ? { width: pageWidth, align: textAlign } : { width: pageWidth });
    const footerRight = rtl ? startX : PAGE_WIDTH - MARGIN - 60;

    function drawLedger(doc, { singlePage, pageHeight }) {
      registerPdfFonts(doc);
      let y = MARGIN;
      const drawTitle = (continued = false) => {
        let titleY = MARGIN;
        if (!continued) {
          doc.font(font(true)).fontSize(15).fillColor('#111827');
          doc.text(company?.name || 'GTEX', startX, titleY, align());
          titleY = doc.y + 2;
          doc.font(font(true)).fontSize(11).fillColor('#374151');
          doc.text(tr(language, 'generalLedger'), startX, titleY, align());
          titleY = doc.y + 2;
        } else {
          doc.font(font(true)).fontSize(10).fillColor('#374151');
          doc.text(tr(language, 'generalLedgerContinued'), startX, titleY, align());
          titleY = doc.y + 2;
        }
        const f = result.filters || {};
        const scopeParts = [];
        if (f.from || f.to) {
          scopeParts.push(`${f.from || tr(language, 'start')} ${tr(language, 'to')} ${f.to || tr(language, 'today')}`);
        }
        if (f.status) scopeParts.push(tr(language, 'statusFilter', { value: statusDisplay(language, f.status) }));
        if (f.voucher_no) scopeParts.push(tr(language, 'voucherFilter', { value: f.voucher_no }));
        if (result.account_summaries?.length === 1) {
          const a = result.account_summaries[0];
          scopeParts.push(
            tr(language, 'accountFilter', { value: `${a.code ? `${a.code} - ` : ''}${a.title}` }),
          );
        } else if (result.account_summaries?.length) {
          scopeParts.push(tr(language, 'accountsSelected', { count: result.account_summaries.length }));
        }
        doc.font(font(false)).fontSize(8).fillColor('#6b7280');
        doc.text(scopeParts.join(' | ') || tr(language, 'allAccountsDates'), startX, titleY, align());
        return doc.y + 8;
      };

      const drawHeaderRow = (headerY) => {
        doc.rect(startX, headerY, tableWidth, 20).fill('#1f2937');
        doc.font(font(true)).fontSize(8).fillColor('#ffffff');
        columns.forEach((col, i) => {
          doc.text(tr(language, col.labelKey), colX[i] + 4, headerY + 6, {
            width: col.width - 8,
            align: col.align,
            lineBreak: false,
            ellipsis: true,
          });
        });
        return headerY + 20;
      };

      y = drawTitle(false);
      y = drawHeaderRow(y);
      const bottomLimit = pageHeight - 46;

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
        doc.font(font(false)).fontSize(8);
        const heights = columns.map((col) =>
          doc.heightOfString(String(values[col.key] ?? ''), { width: col.width - 8 }),
        );
        const rowHeight = Math.max(14, ...heights) + 5;
        if (!singlePage && y + rowHeight > bottomLimit) {
          doc.addPage();
          y = drawTitle(true);
          y = drawHeaderRow(y);
        }
        if (index % 2 === 0) doc.rect(startX, y, tableWidth, rowHeight).fill('#f3f4f6');
        columns.forEach((col, i) => {
          doc.font(font(false)).fontSize(8).fillColor('#111827');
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
        doc.font(font(false)).fontSize(9).fillColor('#6b7280').text(tr(language, 'noLedgerEntries'), startX, y + 10, align());
        y += 26;
      }

      if (!singlePage && y + 70 > bottomLimit) {
        doc.addPage();
        y = drawTitle(true);
      }
      y += 8;
      doc.moveTo(startX, y).lineTo(startX + tableWidth, y).lineWidth(0.8).strokeColor('#9ca3af').stroke();
      y += 6;
      doc.font(font(false)).fontSize(9).fillColor('#374151');
      const totalsRows = [
        ['openingBalance', result.totals.opening_balance],
        ['periodDebit', result.totals.debit],
        ['periodCredit', result.totals.credit],
        ['closingBalance', result.totals.closing_balance],
      ];
      for (const [key, value] of totalsRows) {
        const labelX = rtl ? PAGE_WIDTH - MARGIN - 140 : startX;
        const valueX = rtl ? PAGE_WIDTH - MARGIN - 260 : startX + 140;
        doc.text(tr(language, key), labelX, y, { width: 140, align: rtl ? 'right' : 'left' });
        doc.text(`${currency} ${amountText(value)}`, valueX, y, {
          width: 120,
          align: rtl ? 'left' : 'right',
        });
        y += 13;
      }
      return y;
    }

    const scratch = new PDFDocument({ size: [PAGE_WIDTH, 14000], margin: 0, autoFirstPage: true });
    registerPdfFonts(scratch);
    const measuredEnd = drawLedger(scratch, { singlePage: true, pageHeight: 14000 });
    scratch.end();
    const neededHeight = Math.ceil(measuredEnd + 40);
    const singlePage = neededHeight <= 14000;
    const pageHeight = singlePage ? Math.max(240, neededHeight) : 595.28;

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: [PAGE_WIDTH, pageHeight],
        margin: 0,
        bufferPages: true,
        info: {
          Title: tr(language, 'generalLedger'),
          Author: company?.name || 'GTEX',
          Creator: 'GTEX',
        },
      });
      registerPdfFonts(doc);
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      try {
        drawLedger(doc, { singlePage, pageHeight });
        const range = doc.bufferedPageRange();
        for (let i = 0; i < range.count; i += 1) {
          doc.switchToPage(range.start + i);
          doc.font(font(false)).fontSize(7).fillColor('#6b7280');
          doc.text(
            tr(language, 'generatedAt', {
              date: new Date().toLocaleString(formatLocale(language)),
              count: rows.length,
            }),
            startX,
            doc.page.height - 24,
            { width: pageWidth - 80, align: textAlign, lineBreak: false },
          );
          doc.text(
            tr(language, 'pageOf', { page: i + 1, total: range.count }),
            footerRight,
            doc.page.height - 24,
            { width: 60, align: rtl ? 'left' : 'right', lineBreak: false },
          );
        }
        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  })();
}

export async function listLedgerCustomers(params = {}, user) {
  assertLedgerRead(user);
  const db = getDb();
  const cityId = Number(params.city_id) || null;
  const categoryId = Number(params.category_id) || null;
  const where = ['c.active = 1'];
  const args = [];
  if (cityId) {
    where.push('c.city_id = ?');
    args.push(cityId);
  }
  if (categoryId) {
    where.push('c.category_id = ?');
    args.push(categoryId);
  }
  const rows = (
    await db
      .prepare(
        `SELECT c.id, c.first_name, c.last_name, c.account_title, c.manual_code, c.mobile,
                c.city_id, lc.title AS city_name, c.category_id, cat.title AS category_name,
                COALESCE((SELECT SUM(s.total) FROM sales_transactions s
                          WHERE s.customer_id = c.id AND s.status = 'finalized'), 0) AS balance_minor,
                (SELECT COUNT(*) FROM sales_transactions s WHERE s.customer_id = c.id) AS bill_count
         FROM customers c
         LEFT JOIN locations lc ON lc.id = c.city_id
         LEFT JOIN categories cat ON cat.id = c.category_id
         WHERE ${where.join(' AND ')}
         ORDER BY lower(COALESCE(NULLIF(trim(c.account_title), ''), trim(c.first_name || ' ' || COALESCE(c.last_name, '')))), c.id`,
      )
      .all(...args)
  ).map((row) => ({
    id: row.id,
    display_name:
      row.account_title && String(row.account_title).trim()
        ? String(row.account_title).trim()
        : [row.first_name, row.last_name].filter(Boolean).join(' ').trim(),
    manual_code: row.manual_code || '',
    mobile: row.mobile || '',
    city_id: row.city_id ?? null,
    city_name: row.city_name || '',
    category_id: row.category_id ?? null,
    category_name: row.category_name || '',
    balance: fromMinor(row.balance_minor, 'money'),
    bill_count: Number(row.bill_count || 0),
  }));

  const cities = await db
    .prepare("SELECT id, title FROM locations WHERE kind = 'city' AND active = 1 ORDER BY lower(title)")
    .all();
  let categories;
  if (cityId) {
    categories = await db
      .prepare(
        `SELECT cat.id, cat.title
         FROM categories cat
         WHERE EXISTS (
           SELECT 1 FROM customers c
           WHERE c.category_id = cat.id AND c.active = 1 AND c.city_id = ?
         )
         ORDER BY lower(cat.title)`,
      )
      .all(cityId);
  } else {
    categories = await db
      .prepare('SELECT id, title FROM categories WHERE active = 1 ORDER BY lower(title)')
      .all();
  }
  return {
    rows,
    cities,
    categories,
    filters: { city_id: cityId, category_id: categoryId },
  };
}

function parseIdList(value) {
  if (!value) return [];
  const raw = Array.isArray(value) ? value : String(value).split(',');
  return [...new Set(raw.map((item) => Number(String(item).trim())).filter((n) => Number.isFinite(n) && n > 0))];
}

export async function exportCustomerLedgers(params = {}, user, format = 'pdf') {
  assertLedgerExport(user);
  const lang = resolveLanguage({ query: params });
  const data = await listLedgerCustomers(params, user);
  const requestedIds = parseIdList(params.customer_ids ?? params.ids);
  let customers = data.rows;
  if (requestedIds.length) {
    const wanted = new Set(requestedIds);
    customers = customers.filter((customer) => wanted.has(Number(customer.id)));
  }
  if (!customers.length) {
    throw unprocessable('Select at least one customer to export.');
  }
  const db = getDb();
  const ids = customers.map((customer) => Number(customer.id));
  const sales = await db
    .prepare(
      `SELECT id, customer_id, number, document_date, total, status
       FROM sales_transactions
       WHERE customer_id IN (${ids.map(() => '?').join(', ')})
       ORDER BY customer_id, document_date, id`,
    )
    .all(...ids);
  const byCustomer = new Map();
  for (const customer of customers) {
    byCustomer.set(Number(customer.id), { ...customer, bills: [], closing: 0 });
  }
  for (const sale of sales) {
    const entry = byCustomer.get(Number(sale.customer_id));
    if (!entry || sale.status !== 'finalized') continue;
    const previous = entry.closing;
    const current = fromMinor(sale.total, 'money');
    const final = Number((previous + current).toFixed(2));
    entry.bills.push({
      id: sale.id,
      number: sale.number,
      document_date: sale.document_date,
      status: sale.status,
      previous_balance: previous,
      current_bill: current,
      final_balance: final,
    });
    entry.closing = final;
  }
  const sections = customers.map((customer) => byCustomer.get(Number(customer.id)));
  const company = await db.prepare('SELECT * FROM company_profile WHERE id = 1').get();
  const currency = company?.currency || 'PKR';

  if (format === 'csv') {
    const headers = [
      'customer',
      'code',
      'city',
      'category',
      'date',
      'billNo',
      'previousBalance',
      'currentBill',
      'finalBalance',
      'status',
    ].map((key) => tr(lang, key));
    const lines = [headers.map(csvEscape).join(',')];
    let count = 0;
    for (const section of sections) {
      if (!section.bills.length) {
        lines.push(
          [section.display_name, section.manual_code, section.city_name, section.category_name, '', '', '', '', section.closing.toFixed(2), '']
            .map(csvEscape)
            .join(','),
        );
        continue;
      }
      for (const bill of section.bills) {
        count += 1;
        lines.push(
          [
            section.display_name,
            section.manual_code,
            section.city_name,
            section.category_name,
            bill.document_date,
            bill.number,
            bill.previous_balance.toFixed(2),
            bill.current_bill.toFixed(2),
            bill.final_balance.toFixed(2),
            bill.status,
          ]
            .map(csvEscape)
            .join(','),
        );
      }
    }
    return {
      buffer: Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8'),
      filename: 'customer-ledgers.csv',
      contentType: 'text/csv; charset=utf-8',
      count,
    };
  }
  if (format !== 'pdf') throw unprocessable('Export format must be csv or pdf.');
  const pdf = await buildCustomerLedgerPdf(sections, { currency, company, filters: data.filters, lang });
  return {
    buffer: pdf,
    filename: 'customer-ledgers.pdf',
    contentType: 'application/pdf',
    count: sections.length,
  };
}

function buildCustomerLedgerPdf(sections, { currency, company, filters, lang = 'en' }) {
  const language = normalizeLanguage(lang);
  return (async () => {
    const PAGE_WIDTH = 595.28;
    const A4_HEIGHT = 841.89;
    const MARGIN = 36;
    const pageWidth = PAGE_WIDTH - MARGIN * 2;
    const startX = MARGIN;
    const font = (bold) => pdfFont(language, bold);
    const baseColumns = [
      { key: 'document_date', labelKey: 'date', width: 60, align: 'left' },
      { key: 'number', labelKey: 'billNo', width: 80, align: 'left' },
      { key: 'previous_balance', labelKey: 'previousBalance', width: 105, align: 'right' },
      { key: 'current_bill', labelKey: 'currentBill', width: 100, align: 'right' },
      { key: 'final_balance', labelKey: 'finalBalance', width: 103, align: 'right' },
      { key: 'status', labelKey: 'status', width: 75, align: 'left' },
    ];
    const { columns, colX, tableWidth, rtl } = preparePdfColumns(baseColumns, language, startX);
    const textAlign = rtl ? 'right' : 'left';
    const align = { width: pageWidth, align: textAlign };
    const footerRight = rtl ? startX : PAGE_WIDTH - MARGIN - 60;
    const labelX = rtl ? PAGE_WIDTH - MARGIN - 140 : startX;
    const valueX = rtl ? PAGE_WIDTH - MARGIN - 280 : startX + 140;

    function drawLedgers(doc, { singlePage, pageHeight }) {
      registerPdfFonts(doc);
      let y = MARGIN;
      const drawTitle = (continued = false) => {
        let titleY = MARGIN;
        if (!continued) {
          doc.font(font(true)).fontSize(16).fillColor('#111827');
          doc.text(company?.name || 'GTEX', startX, titleY, align);
          titleY = doc.y + 2;
          doc.font(font(true)).fontSize(12).fillColor('#374151');
          doc.text(tr(language, 'customerLedger'), startX, titleY, align);
          titleY = doc.y + 3;
          const scope = [];
          if (filters.city_id) scope.push(tr(language, 'cityFilter'));
          if (filters.category_id) scope.push(tr(language, 'categoryFilter'));
          scope.push(tr(language, 'customerCount', { count: sections.length }));
          doc.font(font(false)).fontSize(8).fillColor('#6b7280');
          doc.text(scope.join(' | '), startX, titleY, align);
          titleY = doc.y + 10;
        } else {
          doc.font(font(true)).fontSize(10).fillColor('#374151');
          doc.text(tr(language, 'customerLedgerContinued'), startX, titleY, align);
          titleY = doc.y + 10;
        }
        return titleY;
      };

      const drawTableHeader = (headerY) => {
        doc.rect(startX, headerY, tableWidth, 18).fill('#1f2937');
        doc.font(font(true)).fontSize(7.5).fillColor('#ffffff');
        columns.forEach((col, i) => {
          doc.text(tr(language, col.labelKey), colX[i] + 4, headerY + 5, {
            width: col.width - 8,
            align: col.align,
            lineBreak: false,
            ellipsis: true,
          });
        });
        return headerY + 18;
      };

      y = drawTitle(false);
      const bottomLimit = pageHeight - 46;

      sections.forEach((section, sectionIndex) => {
        if (!singlePage && y + 78 > bottomLimit) {
          doc.addPage();
          y = drawTitle(true);
        }
        if (sectionIndex > 0) y += 8;
        doc.font(font(true)).fontSize(11).fillColor('#111827');
        doc.text(section.display_name || tr(language, 'customer'), startX, y, {
          width: pageWidth - 150,
          align: textAlign,
        });
        y = doc.y + 1;
        const meta = [
          section.manual_code ? `${tr(language, 'code')}: ${section.manual_code}` : null,
          section.city_name ? `${tr(language, 'city')}: ${section.city_name}` : null,
          section.category_name ? `${tr(language, 'category')}: ${section.category_name}` : null,
        ].filter(Boolean);
        doc.font(font(false)).fontSize(8).fillColor('#6b7280');
        doc.text(meta.join(' | ') || tr(language, 'noCityCategory'), startX, y, {
          width: pageWidth - 160,
          align: textAlign,
        });
        y = doc.y + 5;
        doc.font(font(true)).fontSize(9).fillColor('#111827');
        const outstandingX = rtl ? startX : startX + pageWidth - 170;
        doc.text(
          tr(language, 'outstanding', { amount: `${currency} ${amountText(section.closing)}` }),
          outstandingX,
          y - 22,
          { width: 170, align: rtl ? 'left' : 'right' },
        );
        y = drawTableHeader(y);

        if (!section.bills.length) {
          doc.font(font(false)).fontSize(8.5).fillColor('#6b7280');
          doc.text(tr(language, 'noFinalizedBills'), startX + 4, y + 7, {
            width: pageWidth - 8,
            align: textAlign,
          });
          y += 24;
        } else {
          section.bills.forEach((bill, index) => {
            const values = {
              document_date: bill.document_date || '',
              number: bill.number || '',
              previous_balance: amountText(bill.previous_balance),
              current_bill: amountText(bill.current_bill),
              final_balance: amountText(bill.final_balance),
              status: statusDisplay(language, bill.status || ''),
            };
            doc.font(font(false)).fontSize(8);
            const heights = columns.map((col) =>
              doc.heightOfString(String(values[col.key] ?? ''), { width: col.width - 8 }),
            );
            const rowHeight = Math.max(14, ...heights) + 4;
            if (!singlePage && y + rowHeight > bottomLimit) {
              doc.addPage();
              y = drawTitle(true);
              y = drawTableHeader(y);
            }
            if (index % 2 === 0) doc.rect(startX, y, tableWidth, rowHeight).fill('#f3f4f6');
            columns.forEach((col, i) => {
              doc.font(font(false)).fontSize(8).fillColor('#111827');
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
        }
        y += 8;
      });

      if (!singlePage && y + 60 > bottomLimit) {
        doc.addPage();
        y = drawTitle(true);
      }
      const totalOutstanding = sections.reduce((sum, section) => sum + Number(section.closing || 0), 0);
      y += 6;
      doc.moveTo(startX, y).lineTo(startX + tableWidth, y).lineWidth(0.8).strokeColor('#9ca3af').stroke();
      y += 6;
      doc.font(font(true)).fontSize(9).fillColor('#374151');
      doc.text(tr(language, 'customers'), labelX, y, { width: 140, align: rtl ? 'right' : 'left' });
      doc.text(String(sections.length), valueX, y, { width: 140, align: rtl ? 'left' : 'right' });
      y += 14;
      doc.text(tr(language, 'totalOutstanding'), labelX, y, { width: 140, align: rtl ? 'right' : 'left' });
      doc.text(`${currency} ${amountText(totalOutstanding)}`, valueX, y, {
        width: 140,
        align: rtl ? 'left' : 'right',
      });
      y += 14;
      return y;
    }

    const scratch = new PDFDocument({ size: [PAGE_WIDTH, 14000], margin: 0, autoFirstPage: true });
    registerPdfFonts(scratch);
    const measuredEnd = drawLedgers(scratch, { singlePage: true, pageHeight: 14000 });
    scratch.end();
    const neededHeight = Math.ceil(measuredEnd + 42);
    const singlePage = neededHeight <= 14000;
    const pageHeight = singlePage ? Math.max(240, neededHeight) : A4_HEIGHT;

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: [PAGE_WIDTH, pageHeight],
        margin: 0,
        bufferPages: true,
        info: {
          Title: tr(language, 'customerLedger'),
          Author: company?.name || 'GTEX',
          Creator: 'GTEX',
        },
      });
      registerPdfFonts(doc);
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      try {
        drawLedgers(doc, { singlePage, pageHeight });
        const range = doc.bufferedPageRange();
        for (let i = 0; i < range.count; i += 1) {
          doc.switchToPage(range.start + i);
          doc.font(font(false)).fontSize(7).fillColor('#6b7280');
          doc.text(
            tr(language, 'generatedCustomers', {
              date: new Date().toLocaleString(formatLocale(language)),
              count: sections.length,
            }),
            startX,
            doc.page.height - 24,
            { width: pageWidth - 80, align: textAlign, lineBreak: false },
          );
          doc.text(
            tr(language, 'pageOf', { page: i + 1, total: range.count }),
            footerRight,
            doc.page.height - 24,
            { width: 60, align: rtl ? 'left' : 'right', lineBreak: false },
          );
        }
        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  })();
}

export async function reverseLedgerEntry(entryId, payload, user) {
  return reverseMovement(entryId, payload, user);
}
