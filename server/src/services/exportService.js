import PDFDocument from 'pdfkit';
import { getDb } from '../db/database.js';
import { hasPermission } from '../core/permissions.js';
import { fromMinor } from '../core/money.js';

function visibleColumns(resource, user) {
  return resource.listColumns.filter((col) => {
    const field = resource.fields.find((f) => f.name === col);
    if (field?.permission) return hasPermission(user, field.permission);
    return true;
  });
}

function headerFor(resource, col) {
  if (col === 'display_name') return 'Name';
  const field = resource.fields.find((f) => f.name === col);
  return field?.label || col;
}

function valueFor(resource, row, col) {
  if (col === 'display_name') return row.display_name || '';
  const field = resource.fields.find((f) => f.name === col);
  let value = row[col];
  if (field?.type === 'ref') value = row[`${col}_label`] ?? value;
  if (value === null || value === undefined) return '';
  if (field?.type === 'boolean') return value ? 'Yes' : 'No';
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

export function buildCsv(resource, rows, user) {
  const cols = visibleColumns(resource, user);
  const lines = [cols.map((c) => csvEscape(headerFor(resource, c))).join(',')];
  for (const row of rows) {
    lines.push(cols.map((c) => csvEscape(valueFor(resource, row, c))).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function buildPdf(resource, rows, user, options = {}) {
  return new Promise((resolve, reject) => {
    (async () => {
    try {
      const cols = visibleColumns(resource, user).slice(0, 9);
      const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const company = await getDb().prepare('SELECT name FROM company_profile WHERE id = 1').get();
      const pageWidth = doc.page.width - 60;
      const colWidth = pageWidth / Math.max(1, cols.length);
      const startX = 30;

      doc.fontSize(16).fillColor('#111827').text(company?.name || 'Ledger Book', { align: 'left' });
      doc.fontSize(11).fillColor('#374151').text(resource.title, { continued: false });
      if (options.subtitle) doc.fontSize(8).fillColor('#6b7280').text(options.subtitle);
      doc.moveDown(0.6);

      function drawHeader(y) {
        doc.rect(startX, y, pageWidth, 20).fill('#1f2937');
        doc.fillColor('#ffffff').fontSize(8);
        cols.forEach((col, i) => {
          doc.text(headerFor(resource, col), startX + i * colWidth + 4, y + 6, {
            width: colWidth - 8,
            ellipsis: true,
          });
        });
        return y + 20;
      }

      let y = drawHeader(doc.y);
      doc.fillColor('#111827');
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        doc.fontSize(8);
        const heights = cols.map((col) =>
          doc.heightOfString(valueFor(resource, row, col), { width: colWidth - 8 }),
        );
        const rowHeight = Math.max(16, ...heights) + 4;
        if (y + rowHeight > doc.page.height - 40) {
          doc.addPage();
          y = drawHeader(30);
          doc.fillColor('#111827');
        }
        if (index % 2 === 0) doc.rect(startX, y, pageWidth, rowHeight).fill('#f3f4f6');
        doc.fillColor('#111827');
        cols.forEach((col, i) => {
          doc.text(valueFor(resource, row, col), startX + i * colWidth + 4, y + 3, {
            width: colWidth - 8,
            height: rowHeight - 4,
            ellipsis: true,
          });
        });
        y += rowHeight;
      }
      if (!rows.length) {
        doc.fillColor('#6b7280').text('No records matched the selected filters.', startX, y + 10);
      }
      doc.fontSize(8).fillColor('#6b7280').text(
        `Generated ${new Date().toLocaleString('en-PK')} · ${rows.length} record(s)`,
        startX,
        doc.page.height - 30,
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
