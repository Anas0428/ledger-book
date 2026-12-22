import PDFDocument from 'pdfkit';
import { getDb, nowIso, tx } from '../db/database.js';
import { recordAudit } from '../core/audit.js';
import { forbidden, notFound } from '../core/errors.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor } from '../core/money.js';
import { tradeBalances } from './balanceService.js';
import {
  t as tr,
  registerPdfFonts,
  pdfFont,
  formatLocale,
  isRtl,
  flipAlign,
  normalizeLanguage,
  statusBadge,
} from '../i18n/index.js';

export const SLIP_TEMPLATE_VERSION = 3;

const DOC_CONFIG = {
  sale: {
    docType: 'sale',
    table: 'sales_transactions',
    linesTable: 'sale_lines',
    lineFk: 'sale_id',
    partyTable: 'customers',
    partyFk: 'customer_id',
    priceColumn: 'unit_price',
    slipPrefix: 'SS',
    filePrefix: 'sales-slip',
    title: 'SALES SLIP',
    partyLabel: 'Bill To',
    rateLabel: 'Unit Price',
  },
  purchase: {
    docType: 'purchase',
    table: 'purchase_transactions',
    linesTable: 'purchase_lines',
    lineFk: 'purchase_id',
    partyTable: 'suppliers',
    partyFk: 'supplier_id',
    priceColumn: 'unit_cost',
    slipPrefix: 'PS',
    filePrefix: 'purchase-slip',
    title: 'PURCHASE SLIP',
    partyLabel: 'Supplier',
    rateLabel: 'Unit Cost',
  },
};

export function docConfig(docType) {
  const config = DOC_CONFIG[docType];
  if (!config) throw notFound('Unknown slip document type');
  return config;
}

function assertSlipRead(user) {
  if (!hasPermission(user, 'slips.read')) throw forbidden('You do not have permission to view slips.');
}
function assertSlipGenerate(user) {
  if (!hasPermission(user, 'slips.generate')) throw forbidden('You do not have permission to generate slips.');
}
function assertSlipExport(user) {
  if (!hasPermission(user, 'slips.export')) throw forbidden('You do not have permission to export or share slips.');
}

export function sanitizeFilename(name) {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/^\.+/, '')
    .replace(/-+/g, '-')
    .slice(0, 180);
  const base = cleaned.replace(/\.pdf$/i, '');
  return `${base || 'document'}.pdf`;
}

export function slipNumberFor(docType, transactionId) {
  const config = docConfig(docType);
  return `${config.slipPrefix}-${String(Number(transactionId)).padStart(6, '0')}`;
}

export function slipFilename(docType, slipNo) {
  const config = docConfig(docType);
  return sanitizeFilename(`${config.filePrefix}-${slipNo}.pdf`);
}

export function slipMetadata(row) {
  if (!row) return null;
  return {
    id: row.id,
    slip_no: row.slip_no,
    doc_type: row.doc_type,
    transaction_id: row.transaction_id,
    transaction_number: row.transaction_number,
    status: row.status,
    filename: row.filename,
    size_bytes: row.size_bytes,
    template_version: row.template_version,
    version: row.version,
    generated_by: row.generated_by,
    generated_by_name: row.generated_by_name || null,
    generated_at: row.generated_at,
    saved_by: row.saved_by,
    saved_at: row.saved_at,
    last_exported_by: row.last_exported_by,
    last_exported_by_name: row.last_exported_by_name || null,
    last_exported_at: row.last_exported_at,
    cancelled_by: row.cancelled_by,
    cancelled_at: row.cancelled_at,
    updated_at: row.updated_at,
  };
}

async function loadCompany() {
  const db = getDb();
  const company = await db.prepare('SELECT * FROM company_profile WHERE id = 1').get();
  let logo = null;
  if (company?.logo_path) {
    const file = await db
      .prepare('SELECT content_type, data FROM uploaded_files WHERE name = ?')
      .get(company.logo_path);
    if (file?.data) logo = { data: file.data, contentType: file.content_type };
  }
  return { company: company || { name: 'GTEX', currency: 'PKR' }, logo };
}

export async function loadTradeDocument(docType, transactionId) {
  const config = docConfig(docType);
  const db = getDb();
  const transaction = await db
    .prepare(`SELECT * FROM ${config.table} WHERE id = ?`)
    .get(Number(transactionId));
  if (!transaction) {
    throw notFound(docType === 'sale' ? 'Sale not found' : 'Purchase not found');
  }
  const party = await db
    .prepare(`SELECT * FROM ${config.partyTable} WHERE id = ?`)
    .get(Number(transaction[config.partyFk]));
  const lines = await db
    .prepare(`SELECT * FROM ${config.linesTable} WHERE ${config.lineFk} = ? ORDER BY sort_order, id`)
    .all(transaction.id);
  return { transaction, party, lines };
}

function partyName(party) {
  if (!party) return '';
  if (party.account_title && String(party.account_title).trim()) return String(party.account_title).trim();
  return [party.first_name, party.last_name].filter(Boolean).join(' ').trim();
}

function formatAmount(minor, currency = 'PKR') {
  return formatMajorAmount(fromMinor(minor || 0, 'money'), currency);
}

/** Format an amount that is already in major units (e.g. balance figures). */
function formatMajorAmount(value, currency = 'PKR') {
  const n = Number(value || 0);
  const formatted = new Intl.NumberFormat('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
  return `${currency} ${formatted}`;
}

function formatNumber(minor) {
  return new Intl.NumberFormat('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(fromMinor(minor || 0, 'money') || 0));
}

function formatQty(minor) {
  return new Intl.NumberFormat('en-PK', { maximumFractionDigits: 3 }).format(
    Number(fromMinor(minor || 0, 'qty') || 0),
  );
}

function formatDate(value) {
  if (!value) return '';
  const text = String(value).slice(0, 10);
  const parts = text.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : text;
}

export async function renderSlipPdf({
  docType,
  transaction,
  party,
  lines,
  slipNo,
  companyInfo,
  balances,
  lang = 'en',
}) {
  const language = normalizeLanguage(lang);
  const rtl = isRtl(language);
  const config = docConfig(docType);
  const { company, logo } = companyInfo || (await loadCompany());
  const currency = company?.currency || 'PKR';
  const resolvedSlipNo = slipNo || slipNumberFor(docType, transaction.id);
  const generatedAt = nowIso();
  const resolvedBalances =
    balances ||
    (await tradeBalances(docType, transaction, party?.id));
  const font = (bold) => pdfFont(language, bold);

  const PAGE_WIDTH = 595.28;
  const MARGIN = 36;
  const pageWidth = PAGE_WIDTH - MARGIN * 2;
  const startX = MARGIN;
  const rightX = 360;
  const rightWidth = PAGE_WIDTH - MARGIN - rightX;
  const leftBlockWidth = rightX - 12 - startX;
  const companyX = rtl ? PAGE_WIDTH - MARGIN - leftBlockWidth : startX;
  const companyWidth = leftBlockWidth;
  const docX = rtl ? startX : rightX;
  const docWidth = rightWidth;
  const companyAlign = rtl ? 'right' : 'left';
  const docAlign = rtl ? 'left' : 'right';
  const partyX = rtl ? startX + pageWidth / 2 + 10 : startX;
  const partyWidth = pageWidth / 2 - 10;
  const partyAlign = rtl ? 'right' : 'left';
  const detailsX = rtl ? startX : startX + pageWidth / 2;
  const detailsWidth = pageWidth / 2;
  const detailsAlign = rtl ? 'left' : 'right';
  const slipTitle = tr(language, docType === 'purchase' ? 'purchaseTitle' : 'saleTitle');
  const partyLabel = tr(language, docType === 'purchase' ? 'supplierLabel' : 'billTo');
  const rateLabel = tr(language, docType === 'purchase' ? 'unitCost' : 'unitPrice');

  const baseColumns = [
    { key: 'idx', labelKey: '#', literalLabel: '#', width: 22, align: 'left' },
    { key: 'description', labelKey: 'description', width: 0, align: 'left' },
    { key: 'qty', labelKey: 'qty', width: 46, align: 'right' },
    { key: 'unit', labelKey: 'unit', width: 38, align: 'left' },
    { key: 'rate', label: rateLabel, width: 66, align: 'right' },
    { key: 'discount', labelKey: 'discount', width: 56, align: 'right' },
    { key: 'amount', labelKey: 'lineTotal', width: 74, align: 'right' },
  ];
  const fixedWidth = baseColumns.reduce((sum, col) => sum + col.width, 0);
  baseColumns[1].width = Math.max(120, pageWidth - fixedWidth);
  const columns = rtl
    ? [...baseColumns].reverse().map((col) => ({ ...col, align: flipAlign(col.align) }))
    : baseColumns;
  const totalWidth = columns.reduce((sum, col) => sum + col.width, 0);
  const columnX = [];
  let cursorX = startX;
  for (const column of columns) {
    columnX.push(cursorX);
    cursorX += column.width;
  }
  const columnLabel = (column) =>
    column.literalLabel || column.label || tr(language, column.labelKey);

  function drawSlip(doc, { finalPass, pageHeight }) {
    registerPdfFonts(doc);
    let y = MARGIN;
    let leftEnd = y;
    if (logo?.data) {
      try {
        doc.image(logo.data, rtl ? PAGE_WIDTH - MARGIN - 46 : startX, y, { fit: [46, 46] });
      } catch {
        /* ignore unreadable logo */
      }
    }
    const headerTextX = rtl ? companyX : logo?.data ? startX + 56 : startX;
    const headerTextWidth = Math.max(120, companyWidth - (logo?.data ? 56 : 0));
    doc.font(font(true)).fontSize(18).fillColor('#111827');
    doc.text(company?.name || 'GTEX', headerTextX, y, { width: headerTextWidth, align: companyAlign });
    leftEnd = Math.max(leftEnd, doc.y);
    doc.font(font(false)).fontSize(8.5).fillColor('#374151');
    const companyLines = [
      company?.legal_name,
      company?.address,
      [company?.city, company?.country].filter(Boolean).join(', '),
      company?.phone ? `${tr(language, 'phone')}: ${company.phone}` : null,
      company?.email ? `${tr(language, 'email')}: ${company.email}` : null,
      company?.ntn ? `${tr(language, 'ntn')}: ${company.ntn}` : null,
    ].filter((line) => line && String(line).trim());
    for (const line of companyLines) {
      doc.text(String(line), headerTextX, doc.y, { width: headerTextWidth, align: companyAlign });
      leftEnd = doc.y;
    }

    doc.font(font(true)).fontSize(17).fillColor('#1f2937');
    doc.text(slipTitle, docX, MARGIN, { width: docWidth, align: docAlign });
    let rightEnd = doc.y + 2;
    doc.font(font(false)).fontSize(9).fillColor('#374151');
    const rightLines = [
      `${tr(language, 'slipNo')}: ${resolvedSlipNo}`,
      `${tr(language, 'transactionNo')}: ${transaction.number}`,
      `${tr(language, 'date')}: ${formatDate(transaction.document_date)}`,
      `${tr(language, 'status')}: ${statusBadge(language, transaction.status || 'finalized')}`,
    ];
    for (const line of rightLines) {
      doc.text(line, docX, rightEnd, { width: docWidth, align: docAlign });
      rightEnd = doc.y;
    }
    if (transaction.status === 'cancelled') {
      const bannerX = rtl ? docX : docX + docWidth - 128;
      doc.save();
      doc.rect(bannerX, rightEnd + 8, 128, 26).fillAndStroke('#fee2e2', '#dc2626');
      doc.font(font(true)).fontSize(12).fillColor('#b91c1c');
      doc.text(tr(language, 'cancelledBanner'), bannerX, rightEnd + 15, {
        width: 128,
        align: 'center',
      });
      doc.restore();
      rightEnd += 42;
    }

    y = Math.max(leftEnd, rightEnd) + 12;
    doc.moveTo(startX, y).lineTo(PAGE_WIDTH - MARGIN, y).lineWidth(1).strokeColor('#d1d5db').stroke();
    y += 12;

    // Party and document details
    doc.font(font(true)).fontSize(8).fillColor('#6b7280');
    doc.text(partyLabel.toUpperCase(), partyX, y, { width: partyWidth, align: partyAlign });
    let py = doc.y + 2;
    doc.font(font(true)).fontSize(10).fillColor('#111827');
    doc.text(partyName(party) || '-', partyX, py, { width: partyWidth, align: partyAlign });
    py = doc.y + 1;
    doc.font(font(false)).fontSize(8.5).fillColor('#374151');
    const partyLines = [
      party?.mobile ? `${tr(language, 'mobile')}: ${party.mobile}` : null,
      party?.email ? `${tr(language, 'email')}: ${party.email}` : null,
      party?.address ? `${tr(language, 'address')}: ${party.address}` : null,
      party?.manual_code ? `${tr(language, 'code')}: ${party.manual_code}` : null,
      party?.ntn ? `${tr(language, 'ntn')}: ${party.ntn}` : null,
      party?.cnic ? `${tr(language, 'cnic')}: ${party.cnic}` : null,
      party?.bank_name ? `${tr(language, 'bank')}: ${party.bank_name}` : null,
      party?.bank_account_number ? `${tr(language, 'account')}: ${party.bank_account_number}` : null,
    ].filter(Boolean);
    for (const line of partyLines) {
      doc.text(String(line), partyX, py, { width: partyWidth, align: partyAlign });
      py = doc.y;
    }
    let partyEnd = py;

    doc.font(font(true)).fontSize(8).fillColor('#6b7280');
    doc.text(tr(language, 'documentDetails'), detailsX, y, { width: detailsWidth, align: detailsAlign });
    doc.font(font(false)).fontSize(8.5).fillColor('#374151');
    doc.text(
      `${tr(language, 'generatedLabel')}: ${new Date(generatedAt).toLocaleString(formatLocale(language))}`,
      detailsX,
      y + 13,
      { width: detailsWidth, align: detailsAlign },
    );
    doc.text(`${tr(language, 'currency')}: ${currency}`, detailsX, doc.y + 1, {
      width: detailsWidth,
      align: detailsAlign,
    });
    doc.text(`${tr(language, 'template')}: v${SLIP_TEMPLATE_VERSION}`, detailsX, doc.y + 1, {
      width: detailsWidth,
      align: detailsAlign,
    });
    partyEnd = Math.max(partyEnd, doc.y);
    y = partyEnd + 14;

    // Items table
    const drawTableHeader = (headerY) => {
      doc.rect(startX, headerY, totalWidth, 20).fill('#1f2937');
      doc.font(font(true)).fontSize(8).fillColor('#ffffff');
      columns.forEach((column, index) => {
        doc.text(columnLabel(column), columnX[index] + 4, headerY + 6, {
          width: column.width - 8,
          align: column.align,
          lineBreak: false,
          ellipsis: true,
        });
      });
      return headerY + 20;
    };

    y = drawTableHeader(y);

    lines.forEach((line, index) => {
      const values = {
        idx: String(index + 1),
        description: line.description || '',
        qty: formatQty(line.qty),
        unit: line.unit || '',
        rate: formatNumber(line[config.priceColumn]),
        discount: formatNumber(line.discount),
        amount: formatNumber(line.line_total),
      };
      doc.font(font(false)).fontSize(8);
      const heights = columns.map((column) =>
        doc.heightOfString(values[column.key], { width: column.width - 8 }),
      );
      const rowHeight = Math.max(16, ...heights) + 6;
      if (index % 2 === 0) doc.rect(startX, y, totalWidth, rowHeight).fill('#f3f4f6');
      doc.fillColor('#111827');
      columns.forEach((column, colIndex) => {
        doc.font(font(false)).fontSize(8);
        doc.fillColor('#111827');
        doc.text(values[column.key], columnX[colIndex] + 4, y + 4, {
          width: column.width - 8,
          align: column.align,
        });
      });
      doc.moveTo(startX, y + rowHeight).lineTo(startX + totalWidth, y + rowHeight).lineWidth(0.4).strokeColor('#e5e7eb').stroke();
      y += rowHeight;
    });

    if (!lines.length) {
      doc.fillColor('#6b7280').font(font(false)).fontSize(9).text(tr(language, 'noLineItems'), startX + 4, y + 8, { width: totalWidth, align: rtl ? 'right' : 'left' });
      y += 24;
    }

    y += 10;
    const totalsRows = [
      ['subtotal', transaction.subtotal],
      ['discount', transaction.discount_total],
      ['tax', transaction.tax_total],
      ['additionalCharges', transaction.additional_charges],
    ];
    const totalsBoxWidth = 235;
    const totalsX = rtl ? MARGIN : PAGE_WIDTH - MARGIN - totalsBoxWidth;
    const totalsStartY = y;
    const labelWidth = 120;
    const valueWidth = totalsBoxWidth - 105;
    const totalsLabelX = rtl ? totalsX + totalsBoxWidth - labelWidth : totalsX;
    const totalsValueX = rtl ? totalsX : totalsX + 105;
    const totalsLabelAlign = rtl ? 'right' : 'left';
    const totalsValueAlign = rtl ? 'left' : 'right';
    doc.font(font(false)).fontSize(9).fillColor('#374151');
    totalsRows.forEach(([key, value]) => {
      doc.text(tr(language, key), totalsLabelX, y, { width: labelWidth, align: totalsLabelAlign });
      doc.text(formatAmount(value, currency), totalsValueX, y, { width: valueWidth, align: totalsValueAlign });
      y += 15;
    });
    y += 2;
    doc.moveTo(totalsX, y).lineTo(totalsX + totalsBoxWidth, y).lineWidth(0.8).strokeColor('#9ca3af').stroke();
    y += 6;
    doc.font(font(true)).fontSize(11).fillColor('#111827');
    doc.text(tr(language, 'total'), totalsLabelX, y, { width: labelWidth, align: totalsLabelAlign });
    doc.text(formatAmount(transaction.total, currency), totalsValueX, y, {
      width: valueWidth,
      align: totalsValueAlign,
    });
    y += 22;

    // Previous / current / final balance summary.
    const balanceRows = [
      ['previousBalance', resolvedBalances.previous_balance],
      ['currentBill', resolvedBalances.current_bill],
      ['finalBalance', resolvedBalances.final_balance],
    ];
    doc.font(font(true)).fontSize(8.5).fillColor('#374151');
    doc.text(tr(language, 'customerBalance'), rtl ? totalsX + totalsBoxWidth - 160 : totalsX, y, {
      width: rtl ? 160 : totalsBoxWidth,
      align: totalsLabelAlign,
    });
    y += 13;
    balanceRows.forEach(([key, value], index) => {
      const isFinal = index === balanceRows.length - 1;
      doc.font(font(isFinal)).fontSize(isFinal ? 10 : 9).fillColor(isFinal ? '#111827' : '#374151');
      doc.text(tr(language, key), totalsLabelX, y, { width: labelWidth, align: totalsLabelAlign });
      doc.text(formatMajorAmount(value, currency), totalsValueX, y, {
        width: valueWidth,
        align: totalsValueAlign,
      });
      y += isFinal ? 18 : 15;
    });

    if (transaction.notes || transaction.cancel_reason) {
      y = Math.max(y, totalsStartY) + 4;
      doc.font(font(true)).fontSize(8.5).fillColor('#374151');
      doc.text(tr(language, 'notes'), startX, y, { width: pageWidth, align: rtl ? 'right' : 'left' });
      y = doc.y + 2;
      doc.font(font(false)).fontSize(8.5).fillColor('#4b5563');
      doc.text(transaction.notes || '', startX, y, { width: pageWidth, align: rtl ? 'right' : 'left' });
      y = doc.y + 4;
      if (transaction.cancel_reason) {
        doc.font(font(true)).fontSize(8.5).fillColor('#b91c1c');
        doc.text(tr(language, 'cancellationReason'), startX, y, { width: pageWidth, align: rtl ? 'right' : 'left' });
        doc.font(font(false)).fontSize(8.5).fillColor('#7f1d1d');
        doc.text(transaction.cancel_reason, startX, doc.y + 1, { width: pageWidth, align: rtl ? 'right' : 'left' });
        y = doc.y;
      }
    }

    if (finalPass) {
      const footerY = pageHeight - 24;
      doc.font(font(false)).fontSize(7).fillColor('#6b7280');
      doc.text(
        tr(language, 'footer', {
          date: new Date(generatedAt).toISOString(),
          title: slipTitle,
        }),
        startX,
        footerY,
        { width: pageWidth - 70, lineBreak: false, align: rtl ? 'right' : 'left' },
      );
      doc.text(tr(language, 'pageOf', { page: 1, total: 1 }), rtl ? MARGIN : PAGE_WIDTH - MARGIN - 70, footerY, {
        width: 70,
        align: rtl ? 'left' : 'right',
        lineBreak: false,
      });
    }
    return y;
  }

  // First pass measures the real content height so the page size matches the
  // bill instead of leaving blank space or spilling onto extra pages.
  const scratch = new PDFDocument({
    size: [PAGE_WIDTH, 14000],
    margin: 0,
    autoFirstPage: true,
  });
  registerPdfFonts(scratch);
  const measuredEnd = drawSlip(scratch, { finalPass: false, pageHeight: 14000 });
  scratch.end();
  const pageHeight = Math.min(14300, Math.max(240, Math.ceil(measuredEnd + 48)));

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: [PAGE_WIDTH, pageHeight],
      margin: 0,
      info: {
        Title: `${slipTitle} ${resolvedSlipNo}`,
        Author: company?.name || 'GTEX',
        Subject: slipTitle,
        Creator: 'GTEX',
      },
    });
    registerPdfFonts(doc);
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      drawSlip(doc, { finalPass: true, pageHeight });
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

export async function saveSlip(docType, transactionId, user, { regenerate = false, reason = null, lang = 'en' } = {}) {
  assertSlipGenerate(user);
  const config = docConfig(docType);
  const db = getDb();
  const { transaction, party, lines } = await loadTradeDocument(docType, transactionId);
  const existing = await db
    .prepare('SELECT * FROM slips WHERE doc_type = ? AND transaction_id = ?')
    .get(docType, transaction.id);

  if (existing && !regenerate) {
    return { ...slipMetadata(existing), regenerated: false, already_exists: true };
  }

  const slipNo = existing?.slip_no || slipNumberFor(docType, transaction.id);
  const filename = slipFilename(docType, slipNo);
  const companyInfo = await loadCompany();
  const pdf = await renderSlipPdf({
    docType,
    transaction,
    party,
    lines,
    slipNo,
    companyInfo,
    lang,
  });
  const at = nowIso();
  const slipStatus = transaction.status === 'cancelled' ? 'cancelled' : 'active';

  let row;
  if (existing) {
    row = await tx(async () => {
      // Preserve the previous finalized PDF as an immutable revision.
      await db
        .prepare(
          `INSERT INTO slip_revisions
             (slip_id, slip_no, version, filename, pdf_data, size_bytes, template_version, replaced_by, replaced_at, reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          existing.id,
          existing.slip_no,
          existing.version,
          existing.filename,
          existing.pdf_data,
          existing.size_bytes,
          existing.template_version,
          user.id,
          at,
          String(reason || '').trim() || 'Slip regenerated',
        );
      return db
        .prepare(
          `UPDATE slips
           SET transaction_number = ?, status = ?, filename = ?, pdf_data = ?, size_bytes = ?,
               version = version + 1, saved_by = ?, saved_at = ?, updated_at = ?,
               template_version = ?
           WHERE id = ? RETURNING *`,
        )
        .get(
          transaction.number,
          slipStatus,
          filename,
          pdf,
          pdf.length,
          user.id,
          at,
          at,
          SLIP_TEMPLATE_VERSION,
          existing.id,
        );
    });
    await recordAudit({
      actor: user,
      entity: 'slips',
      recordId: row.slip_no,
      action: 'slip_regenerated',
      before: { version: existing.version, size_bytes: existing.size_bytes },
      after: {
        slip_id: row.id,
        slip_no: row.slip_no,
        filename: row.filename,
        doc_type: docType,
        transaction_id: transaction.id,
        transaction_number: transaction.number,
        version: row.version,
        size_bytes: row.size_bytes,
      },
    });
    return { ...slipMetadata(row), regenerated: true, already_exists: true };
  }

  row = await db
    .prepare(
      `INSERT INTO slips
         (slip_no, doc_type, transaction_id, transaction_number, status, filename, pdf_data, size_bytes,
          template_version, version, generated_by, generated_at, saved_by, saved_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?) RETURNING *`,
    )
    .get(
      slipNo,
      docType,
      transaction.id,
      transaction.number,
      slipStatus,
      filename,
      pdf,
      pdf.length,
      SLIP_TEMPLATE_VERSION,
      user.id,
      at,
      user.id,
      at,
      at,
    );
  await recordAudit({
    actor: user,
    entity: 'slips',
    recordId: row.slip_no,
    action: 'slip_generated',
    after: {
      slip_id: row.id,
      slip_no: row.slip_no,
      filename: row.filename,
      doc_type: docType,
      transaction_id: transaction.id,
      transaction_number: transaction.number,
      version: row.version,
      size_bytes: row.size_bytes,
    },
  });
  return { ...slipMetadata(row), regenerated: false, already_exists: false };
}

export async function getSlipMetadata(docType, transactionId, user) {
  assertSlipRead(user);
  configCheck(docType);
  const row = await getDb()
    .prepare(
      `SELECT s.*, g.full_name AS generated_by_name, e.full_name AS last_exported_by_name
       FROM slips s
       LEFT JOIN users g ON g.id = s.generated_by
       LEFT JOIN users e ON e.id = s.last_exported_by
       WHERE s.doc_type = ? AND s.transaction_id = ?`,
    )
    .get(docType, Number(transactionId));
  if (!row) throw notFound('No slip has been generated for this transaction.');
  return slipMetadata(row);
}

function configCheck(docType) {
  docConfig(docType);
}

export async function getSlipPdf(docType, transactionId, user, { recordExport = true, method = 'download', lang = 'en' } = {}) {
  assertSlipExport(user);
  configCheck(docType);
  const db = getDb();
  let row = await db
    .prepare('SELECT * FROM slips WHERE doc_type = ? AND transaction_id = ?')
    .get(docType, Number(transactionId));
  if (!row) throw notFound('No saved slip PDF exists for this transaction. Generate the slip first.');
  if (Number(row.template_version || 0) < SLIP_TEMPLATE_VERSION) {
    // Older templates stored incorrect balance figures. Refresh them before
    // exporting so existing slips also download with the corrected layout.
    if (hasPermission(user, 'slips.generate')) {
      await saveSlip(docType, transactionId, user, {
        regenerate: true,
        reason: `Slip template upgraded to v${SLIP_TEMPLATE_VERSION}`,
        lang,
      });
      row = await db
        .prepare('SELECT * FROM slips WHERE doc_type = ? AND transaction_id = ?')
        .get(docType, Number(transactionId));
    }
  }
  // Render on demand so the downloaded slip always matches the requested
  // language; the stored PDF remains the canonical generated artifact.
  const { transaction, party, lines } = await loadTradeDocument(docType, transactionId);
  const companyInfo = await loadCompany();
  const buffer = await renderSlipPdf({
    docType,
    transaction,
    party,
    lines,
    slipNo: row.slip_no,
    companyInfo,
    lang,
  });
  if (recordExport) {
    const at = nowIso();
    await db
      .prepare('UPDATE slips SET last_exported_by = ?, last_exported_at = ? WHERE id = ?')
      .run(user.id, at, row.id);
    await recordAudit({
      actor: user,
      entity: 'slips',
      recordId: row.slip_no,
      action: 'slip_exported',
      after: {
        slip_id: row.id,
        slip_no: row.slip_no,
        filename: row.filename,
        doc_type: docType,
        transaction_id: row.transaction_id,
        transaction_number: row.transaction_number,
        method,
        size_bytes: buffer.length,
      },
    });
  }
  return {
    buffer,
    filename: row.filename,
    contentType: 'application/pdf',
    slipNo: row.slip_no,
  };
}

export async function previewSlipPdf(docType, transactionId, user, lang = 'en') {
  assertSlipRead(user);
  configCheck(docType);
  const { transaction, party, lines } = await loadTradeDocument(docType, transactionId);
  const companyInfo = await loadCompany();
  const existing = await getDb()
    .prepare('SELECT slip_no FROM slips WHERE doc_type = ? AND transaction_id = ?')
    .get(docType, transaction.id);
  const slipNo = existing?.slip_no || slipNumberFor(docType, transaction.id);
  const buffer = await renderSlipPdf({ docType, transaction, party, lines, slipNo, companyInfo, lang });
  return { buffer, filename: slipFilename(docType, slipNo), slipNo };
}

export async function recordSlipShare(docType, transactionId, user, payload = {}) {
  assertSlipExport(user);
  configCheck(docType);
  const row = await getDb()
    .prepare('SELECT * FROM slips WHERE doc_type = ? AND transaction_id = ?')
    .get(docType, Number(transactionId));
  if (!row) throw notFound('No saved slip PDF exists for this transaction. Generate the slip first.');
  const method = String(payload.method || 'operating-system-share').slice(0, 80);
  const success = payload.success !== false;
  const reason = payload.error ? String(payload.error).slice(0, 500) : null;
  await recordAudit({
    actor: user,
    entity: 'slips',
    recordId: row?.slip_no || null,
    action: success ? 'slip_shared' : 'slip_share_failed',
    after: {
      slip_id: row?.id ?? null,
      slip_no: row?.slip_no ?? null,
      doc_type: docType,
      transaction_id: Number(transactionId),
      filename: row?.filename ?? null,
      method,
      success,
      error: reason,
    },
    reason,
  });
  return { ok: true };
}

export async function cancelSlip(docType, transactionId, user, reason, at = nowIso()) {
  const db = getDb();
  const row = await db
    .prepare('SELECT * FROM slips WHERE doc_type = ? AND transaction_id = ?')
    .get(docType, Number(transactionId));
  if (!row || row.status === 'cancelled') return false;
  await db
    .prepare(
      `UPDATE slips SET status = 'cancelled', cancelled_by = ?, cancelled_at = ?, updated_at = ? WHERE id = ?`,
    )
    .run(user.id, at, at, row.id);
  await recordAudit({
    actor: user,
    entity: 'slips',
    recordId: row.slip_no,
    action: 'slip_cancelled',
    before: { status: row.status },
    after: {
      slip_id: row.id,
      slip_no: row.slip_no,
      doc_type: docType,
      transaction_id: row.transaction_id,
      transaction_number: row.transaction_number,
      status: 'cancelled',
    },
    reason,
  });
  return true;
}
