import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';

export function Spinner({ label, hint }) {
  const { t } = useTranslation();
  const resolvedLabel = label || t('common.loading');
  const resolvedHint = hint === undefined ? t('common.syncingLatestRecords') : hint;
  return (
    <div className="loading-block" role="status" aria-live="polite">
      <span className="loader-orbit" aria-hidden="true">
        <span className="loader-ring" />
        <span className="loader-core">
          <Loader2 size={18} className="spin" />
        </span>
      </span>
      <span className="loading-copy">
        <strong>{resolvedLabel}</strong>
        <small>{resolvedHint}</small>
      </span>
    </div>
  );
}

export function SkeletonLine({ width = '100%', height = 14, className = '' }) {
  return <span className={`skeleton-line ${className}`} style={{ width, height }} aria-hidden="true" />;
}

export function TableSkeleton({ rows = 6, cols = 5 }) {
  const { t } = useTranslation();
  return (
    <div className="skeleton-table" role="status" aria-live="polite">
      <span className="sr-only">{t("common.loadingRecords")}</span>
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
  const { t } = useTranslation();
  return (
    <div className="page-skeleton" role="status" aria-live="polite">
      <span className="sr-only">{t("common.loadingPage")}</span>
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
  const { t } = useTranslation();
  return (
    <div className="page-skeleton" role="status" aria-live="polite">
      <span className="sr-only">{t("common.loadingForm")}</span>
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
  const { t } = useTranslation();
  return (
    <div className="page-skeleton" role="status" aria-live="polite">
      <span className="sr-only">{t("common.loadingDetails")}</span>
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
