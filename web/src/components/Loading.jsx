import { Loader2 } from 'lucide-react';

export function Spinner({ label = 'Loading…', hint = 'Syncing the latest records…' }) {
  return (
    <div className="loading-block" role="status" aria-live="polite">
      <span className="loader-orbit" aria-hidden="true">
        <span className="loader-ring" />
        <span className="loader-core">
          <Loader2 size={18} className="spin" />
        </span>
      </span>
      <span className="loading-copy">
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
    </div>
  );
}

export function SkeletonLine({ width = '100%', height = 14, className = '' }) {
  return <span className={`skeleton-line ${className}`} style={{ width, height }} aria-hidden="true" />;
}

export function TableSkeleton({ rows = 6, cols = 5 }) {
  return (
    <div className="skeleton-table" role="status" aria-live="polite">
      <span className="sr-only">Loading records…</span>
      <div aria-hidden="true">
        {Array.from({ length: rows }).map((_, r) => (
          <div className="skeleton-row" key={r}>
            {Array.from({ length: cols }).map((__, c) => (
              <span className="skeleton-cell" key={c} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PageSkeleton({ withHeader = true }) {
  return (
    <div className="page-skeleton" role="status" aria-live="polite">
      <span className="sr-only">Loading page…</span>
      <div aria-hidden="true">
        {withHeader ? (
          <div className="skeleton-header">
            <SkeletonLine width="32%" height={22} />
            <SkeletonLine width="56%" height={12} />
          </div>
        ) : null}
        <div className="skeleton-card-row">
          <div className="skeleton-card" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
        <div className="skeleton-panel">
          <TableSkeleton rows={6} cols={4} />
        </div>
      </div>
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div className="page-skeleton" role="status" aria-live="polite">
      <span className="sr-only">Loading form…</span>
      <div aria-hidden="true">
        <div className="skeleton-header">
          <SkeletonLine width="30%" height={22} />
          <SkeletonLine width="50%" height={12} />
        </div>
        <div className="skeleton-panel">
          <div className="skeleton-form-grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div className="skeleton-field" key={i}>
                <SkeletonLine width="38%" height={11} />
                <SkeletonLine width="100%" height={38} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="page-skeleton" role="status" aria-live="polite">
      <span className="sr-only">Loading details…</span>
      <div aria-hidden="true">
        <div className="skeleton-header">
          <SkeletonLine width="28%" height={22} />
          <SkeletonLine width="46%" height={12} />
        </div>
        <div className="skeleton-panel">
          <TableSkeleton rows={5} cols={4} />
        </div>
      </div>
    </div>
  );
}

export default Spinner;
