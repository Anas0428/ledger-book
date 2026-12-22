import PDFDocument from 'pdfkit';
import { getDb } from '../db/database.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor } from '../core/money.js';
import {
  t as tr,
  resolveLanguage,
  translateMeta,
  registerPdfFonts,
  pdfFont,
  formatLocale,
  isRtl,
  normalizeLanguage,
} from '../i18n/index.js';

function visibleColumns(resource, user) {
  return resource.listColumns.filter((col) => {
    const field = resource.fields.find((f) => f.name === col);
    if (field?.permission) return hasPermission(user, field.permission);
    return true;
  });
}

function headerFor(resource, col, lang = 'en') {
  if (col === 'display_name') return tr(lang, 'name');
  const field = resource.fields.find((f) => f.name === col);
  return translateMeta(lang, field?.label || col) || col;
}

function valueFor(resource, row, col, lang = 'en') {
  if (col === 'display_name') return row.display_name || '';
  const field = resource.fields.find((f) => f.name === col);
  let value = row[col];
  if (field?.type === 'ref') value = row[`${col}_label`] ?? value;
  if (value === null || value === undefined) return '';
  if (field?.type === 'boolean') return value ? tr(lang, 'yes') : tr(lang, 'no');
  if (field?.type === 'money') return fromMinor(value, 'money').toFixed(2);
  if (field?.type === 'qty') return String(fromMinor(value, 'qty'));
  if (field?.type === 'percent') return `${fromMinor(value, 'percent')}%`;
  if (field?.type === 'date') return String(value).slice(0, 10);
  return String(value);
}

function csvEscape(value) {
  let text = String(value ?? '');
  // Reduce spreadsheet formula-injection risk (NFR-EXP-006).
  if (/^[=+@\t\r]/.test(text) || (/^-/.test(text) && !/^-?\d+(\.\d+)?$/.test(text))) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function buildCsv(resource, rows, user, lang = 'en') {
  const language = normalizeLanguage(lang);
  const cols = visibleColumns(resource, user);
  const lines = [cols.map((c) => csvEscape(headerFor(resource, c, language))).join(',')];
  for (const row of rows) {
    lines.push(cols.map((c) => csvEscape(valueFor(resource, row, c, language))).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function buildPdf(resource, rows, user, options = {}) {
  const language = normalizeLanguage(options.lang);
  return new Promise((resolve, reject) => {
    (async () => {
      try {
        const rtl = isRtl(language);
        const cols = visibleColumns(resource, user).slice(0, 9);
        const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 });
        registerPdfFonts(doc);
        const chunks = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        const company = await getDb().prepare('SELECT name FROM company_profile WHERE id = 1').get();
        const pageWidth = doc.page.width - 60;
        const colWidth = pageWidth / Math.max(1, cols.length);
        const startX = 30;
        const align = rtl ? 'right' : 'left';
        const font = (bold) => pdfFont(language, bold);
        const title = translateMeta(language, resource.title) || resource.title;
        const orderedCols = rtl ? [...cols].reverse() : cols;
        const colXFor = (index) => (rtl ? doc.page.width - 30 - (index + 1) * colWidth : startX + index * colWidth);

        doc.font(font(true)).fontSize(16).fillColor('#111827').text(company?.name || 'GTEX', startX, doc.y, { width: pageWidth, align });
        doc.font(font(false)).fontSize(11).fillColor('#374151').text(title, { width: pageWidth, align });
        if (options.subtitle) {
          doc.fontSize(8).fillColor('#6b7280').text(translateMeta(language, options.subtitle) || options.subtitle, { width: pageWidth, align });
        }
        doc.moveDown(0.6);

        function drawHeader(y) {
          doc.rect(startX, y, pageWidth, 20).fill('#1f2937');
          doc.fillColor('#ffffff').font(font(true)).fontSize(8);
          orderedCols.forEach((col, i) => {
            doc.text(headerFor(resource, col, language), colXFor(i) + 4, y + 6, {
              width: colWidth - 8,
              align,
              ellipsis: true,
            });
          });
          return y + 20;
        }

        let y = drawHeader(doc.y);
        doc.fillColor('#111827');
        for (let index = 0; index < rows.length; index += 1) {
          const row = rows[index];
          doc.font(font(false)).fontSize(8);
          const heights = orderedCols.map((col) =>
            doc.heightOfString(valueFor(resource, row, col, language), { width: colWidth - 8 }),
          );
          const rowHeight = Math.max(16, ...heights) + 4;
          if (y + rowHeight > doc.page.height - 40) {
            doc.addPage();
            y = drawHeader(30);
            doc.fillColor('#111827');
          }
          if (index % 2 === 0) doc.rect(startX, y, pageWidth, rowHeight).fill('#f3f4f6');
          doc.fillColor('#111827');
          orderedCols.forEach((col, i) => {
            doc.font(font(false)).fontSize(8).fillColor('#111827');
            doc.text(valueFor(resource, row, col, language), colXFor(i) + 4, y + 3, {
              width: colWidth - 8,
              height: rowHeight - 4,
              align,
              ellipsis: true,
            });
          });
          y += rowHeight;
        }
        if (!rows.length) {
          doc.fillColor('#6b7280').font(font(false)).text(tr(language, 'noRecords'), startX, y + 10, { width: pageWidth, align });
        }
        doc.fontSize(8).fillColor('#6b7280').text(
          tr(language, 'generatedRecords', {
            date: new Date().toLocaleString(formatLocale(language)),
            count: rows.length,
          }),
          startX,
          doc.page.height - 30,
          { width: pageWidth, align },
        );
        doc.end();
      } catch (error) {
        reject(error);
      }
    })();
  });
}

export function exportFilename(resource, format) {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return `${resource.key}-${stamp}.${format}`;
}
