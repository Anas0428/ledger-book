import { useEffect } from 'react';

const SKIP_LABELS = new Set(['actions', 'open', 'edit', 'view', 'select']);

function headerLabel(th) {
  if (th.classList.contains('actions-col')) return '';
  const raw = (th.textContent || '')
    .replace(/[↑↓▲▼]/g, '')
    .replace(/\s+[\^v]$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return th.querySelector('input[type="checkbox"]') ? 'Select' : '';
  if (SKIP_LABELS.has(raw.toLowerCase())) return '';
  return raw;
}

function labelTable(table) {
  const headRow = table.tHead?.rows?.[0];
  if (!headRow) return;
  const labels = Array.from(headRow.cells).map(headerLabel);
  for (const body of table.tBodies) {
    for (const row of body.rows) {
      if (row.classList.contains('audit-expand')) continue;
      const cells = Array.from(row.cells);
      if (cells.length === 1 && cells[0].colSpan > 1) continue;
      let col = 0;
      for (const cell of cells) {
        if (cell.colSpan > 1) {
          col += cell.colSpan;
          continue;
        }
        const label =
          cell.classList.contains('actions-col') || cell.classList.contains('expand-cell')
            ? ''
            : labels[col] || '';
        if (cell.dataset.label !== label) cell.dataset.label = label;
        const hasControl = Boolean(cell.querySelector('input, select, textarea, button, a, img'));
        const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
        const empty = !hasControl && (text === '' || text === '—' || text === '-');
        if (empty) {
          if (cell.dataset.empty !== 'true') cell.dataset.empty = 'true';
        } else if (cell.dataset.empty) {
          delete cell.dataset.empty;
        }
        col += 1;
      }
    }
  }
}

/**
 * Adds column labels to every data-table cell so the CSS can stack each row as
 * a readable card on phones. Handles tables rendered later (async loads,
 * route changes and modals) via a lightweight observer.
 */
export function useMobileTableLabels() {
  useEffect(() => {
    const scan = () => {
      document.querySelectorAll('table.data-table').forEach(labelTable);
    };
    scan();
    let frame = 0;
    const observer = new MutationObserver(() => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        scan();
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
}
