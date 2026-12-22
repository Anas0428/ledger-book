import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export default function Pagination({ page = 1, pages = 1, total = 0, pageSize = 20, onPage, onPageSize }) {
  const { t } = useTranslation();
  if (!total) return null;
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);
  return (
    <div className="pagination">
      <div className="pagination-info">{t("common.showing")}{' '}<strong>{start}–{end}</strong>{' '}{t("common.of")}{' '}<strong>{total.toLocaleString()}</strong>
      </div>
      <div className="pagination-controls">
        {onPageSize ? (
          <select
            className="page-size"
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            aria-label={t("common.rowsPerPage")}
          >
            {[10, 20, 50, 100, 200].map((n) => (
              <option key={n} value={n}>
                {n}{' '}{t("common.page")}{' '}</option>
            ))}
          </select>
        ) : null}
        <button type="button" className="icon-btn" onClick={() => onPage(1)} disabled={page <= 1} title={t("common.firstPage")} aria-label={t("common.firstPage")}>
          <ChevronsLeft size={16} className="rtl-flip" aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" onClick={() => onPage(page - 1)} disabled={page <= 1} title={t("common.previousPage")} aria-label={t("common.previousPage")}>
          <ChevronLeft size={16} className="rtl-flip" aria-hidden="true" />
        </button>
        <span className="page-indicator">
          {page} / {pages}
        </span>
        <button type="button" className="icon-btn" onClick={() => onPage(page + 1)} disabled={page >= pages} title={t("common.nextPage")} aria-label={t("common.nextPage")}>
          <ChevronRight size={16} className="rtl-flip" aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" onClick={() => onPage(pages)} disabled={page >= pages} title={t("common.lastPage")} aria-label={t("common.lastPage")}>
          <ChevronsRight size={16} className="rtl-flip" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
