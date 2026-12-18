import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export default function Pagination({ page = 1, pages = 1, total = 0, pageSize = 20, onPage, onPageSize }) {
  if (!total) return null;
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);
  return (
    <div className="pagination">
      <div className="pagination-info">
        Showing <strong>{start}–{end}</strong> of <strong>{total.toLocaleString()}</strong>
      </div>
      <div className="pagination-controls">
        {onPageSize ? (
          <select
            className="page-size"
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            aria-label="Rows per page"
          >
            {[10, 20, 50, 100, 200].map((n) => (
              <option key={n} value={n}>
                {n} / page
              </option>
            ))}
          </select>
        ) : null}
        <button type="button" className="icon-btn" onClick={() => onPage(1)} disabled={page <= 1} title="First page" aria-label="First page">
          <ChevronsLeft size={16} aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" onClick={() => onPage(page - 1)} disabled={page <= 1} title="Previous page" aria-label="Previous page">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span className="page-indicator">
          {page} / {pages}
        </span>
        <button type="button" className="icon-btn" onClick={() => onPage(page + 1)} disabled={page >= pages} title="Next page" aria-label="Next page">
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" onClick={() => onPage(pages)} disabled={page >= pages} title="Last page" aria-label="Last page">
          <ChevronsRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
