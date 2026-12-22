import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  History,
  Search,
  Download,
  RefreshCw,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { api, download, queryString } from '../api.js';
import { useToast } from '../context/ToastContext.jsx';
import { formatDateTime, prettyJson } from '../utils.js';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import Badge from '../components/Badge.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Modal from '../components/Modal.jsx';
import { TableSkeleton } from '../components/Loading.jsx';
import { useMetaT } from '../i18n/meta.js';

const ACTION_KEYS = {
  create: 'audit.actionCreate',
  update: 'audit.actionUpdate',
  archive: 'audit.actionArchive',
  restore: 'audit.actionRestore',
  login: 'audit.actionLogin',
  login_failed: 'audit.actionLoginFailed',
  logout: 'audit.actionLogout',
  stock_adjust: 'audit.actionStockAdjust',
  finalize: 'audit.actionFinalize',
  bulk_update: 'audit.actionBulkUpdate',
  backup: 'audit.actionBackup',
  password: 'audit.actionPassword',
  balance_movement: 'audit.actionBalanceMovement',
};

const TONES = {
  create: 'green',
  update: 'blue',
  archive: 'amber',
  restore: 'teal',
  login: 'gray',
  login_failed: 'red',
  stock_adjust: 'amber',
  finalize: 'purple',
  bulk_update: 'amber',
  backup: 'teal',
  password: 'gray',
  balance_movement: 'blue',
};

function entityLabel(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function translateAction(t, mt, action, label) {
  if (label) return mt(label);
  if (ACTION_KEYS[action]) return t(ACTION_KEYS[action]);
  return action || '';
}

export default function AuditTrailPage() {
  const { t } = useTranslation();
  const mt = useMetaT();
  const { notify } = useToast();
  const [rows, setRows] = useState([]);
  const [facets, setFacets] = useState({ entities: [], actions: [], actors: [] });
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [filters, setFilters] = useState({ q: '', entity: '', action: '', actor_id: '', from: '', to: '' });
  const [applied, setApplied] = useState(filters);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setApplied((current) => ({ ...current, q: filters.q }));
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [filters.q]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api(`/audit${queryString({ ...applied, page, pageSize })}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setRows(data.rows);
        setFacets(data.facets);
        setTotal(data.total);
        setPages(data.pages);
        setPage(data.page);
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [applied, page, pageSize, reload]);

  const activeFilters = useMemo(
    () => Object.entries(applied).filter(([, value]) => value !== '' && value !== undefined && value !== null).length,
    [applied],
  );

  function update(name, value) {
    setFilters((current) => ({ ...current, [name]: value }));
    if (name !== 'q') {
      setApplied((current) => ({ ...current, [name]: value }));
      setPage(1);
    }
  }

  function reset() {
    const blank = { q: '', entity: '', action: '', actor_id: '', from: '', to: '' };
    setFilters(blank);
    setApplied(blank);
    setPage(1);
  }

  async function exportCsv() {
    try {
      const exportParams = { ...applied };
      delete exportParams.page;
      const count = await download(`/audit/export${queryString(exportParams)}`, 'audit-trail.csv');
      notify(t('audit.eventsExported', { count: Number(count).toLocaleString('en-PK') }));
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function openDetails(row) {
    if (row.before !== undefined || row.after !== undefined) {
      setSelected(row);
      return;
    }
    try {
      setSelected(await api(`/audit/${row.id}`));
    } catch (error) {
      setSelected({ ...row, before: null, after: null, reason: error.message });
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow={t("audit.system")}
        title={t("audit.auditTrail")}
        subtitle={t("audit.everyCreateUpdateArchiveStockMovementPrice")}
        actions={
          <button type="button" className="btn btn-secondary" onClick={exportCsv}>
            <Download size={16} aria-hidden="true" />{' '}{t("audit.exportCsv")}{' '}</button>
        }
      />

      <div className="toolbar">
        <div className="toolbar-search">
          <Search size={16} aria-hidden="true" />
          <input
            value={filters.q}
            onChange={(e) => update('q', e.target.value)}
            placeholder={t("audit.searchActorEntityActionOrRecord")}
            aria-label={t("audit.searchAuditTrail")}
          />
        </div>
        <div className="toolbar-actions">
          <Badge tone={activeFilters ? 'blue' : 'gray'}>
            <Filter size={13} aria-hidden="true" /> {activeFilters}{' '}{t("audit.activeFilterS")}{' '}</Badge>
          <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>{t("audit.reset")}{' '}</button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setReload((n) => n + 1)}
            title={t("audit.refresh")}
            aria-label={t("audit.refreshAuditTrail")}
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </div>

      <section className="panel">
        <div className="filter-grid audit-filter-grid">
          <label className="field">
            <span className="field-label">{t("audit.entity")}</span>
            <select value={filters.entity} onChange={(e) => update('entity', e.target.value)}>
              <option value="">{t("audit.allEntities")}</option>
              {facets.entities.map((entity) => (
                <option key={entity} value={entity}>
                  {mt(entityLabel(entity))}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">{t("audit.action")}</span>
            <select value={filters.action} onChange={(e) => update('action', e.target.value)}>
              <option value="">{t("audit.allActions")}</option>
              {facets.actions.map((action) => (
                <option key={action} value={action}>
                  {translateAction(t, mt, action)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">{t("audit.actor")}</span>
            <select value={filters.actor_id} onChange={(e) => update('actor_id', e.target.value)}>
              <option value="">{t("audit.allUsers")}</option>
              {facets.actors.map((actor) => (
                <option key={actor.actor_id} value={actor.actor_id}>
                  {actor.actor_name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">{t("audit.from")}</span>
            <input type="date" value={filters.from} onChange={(e) => update('from', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{t("audit.to")}</span>
            <input type="date" value={filters.to} onChange={(e) => update('to', e.target.value)} />
          </label>
        </div>
      </section>

      <div className="table-card">
        {loading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : error ? (
          <div className="error-panel">
            <AlertCircle size={20} aria-hidden="true" />
            <div>
              <strong>{t("audit.couldNotLoadTheAuditTrail")}</strong>
              <p>{error.message}</p>
            </div>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={History} title={t("audit.noAuditEvents")} message={t("audit.eventsWillAppearAsRecordsAreCreated")} />
        ) : (
          <div className="table-scroll">
            <table className="data-table audit-events">
              <thead>
                <tr>
                  <th />
                  <th>{t("audit.when")}</th>
                  <th>{t("audit.actor")}</th>
                  <th>{t("audit.action")}</th>
                  <th>{t("audit.entity")}</th>
                  <th>{t("audit.record")}</th>
                  <th>{t("audit.reason")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <EventRow key={row.id} row={row} onOpen={() => openDetails(row)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {total > 0 ? (
          <Pagination
            page={page}
            pages={pages}
            total={total}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        ) : null}
      </div>

      {selected ? (
        <Modal
          title={translateAction(t, mt, selected.action, selected.action_label)}
          subtitle={`${mt(entityLabel(selected.entity))} ${selected.record_id || ''} · ${formatDateTime(selected.at)} · ${selected.actor_name}`}
          size="lg"
          onClose={() => setSelected(null)}
          footer={
            <button type="button" className="btn btn-secondary" onClick={() => setSelected(null)}>{t("audit.close")}{' '}</button>
          }
        >
          <div className="audit-detail">
            <div className="audit-meta">
              <div>
                <span>{t("audit.action")}</span>
                <strong>{translateAction(t, mt, selected.action, selected.action_label)}</strong>
              </div>
              <div>
                <span>{t("audit.entity")}</span>
                <strong>{mt(entityLabel(selected.entity))}</strong>
              </div>
              <div>
                <span>{t("audit.record")}</span>
                <strong>{selected.record_id || '—'}</strong>
              </div>
              <div>
                <span>{t("audit.reason")}</span>
                <strong>{selected.reason || '—'}</strong>
              </div>
            </div>
            <div className="audit-json-grid">
              <div>
                <h3>{t("audit.before")}</h3>
                <pre className="json-block">{prettyJson(selected.before)}</pre>
              </div>
              <div>
                <h3>{t("audit.after")}</h3>
                <pre className="json-block">{prettyJson(selected.after)}</pre>
              </div>
            </div>
          </div>
        </Modal>
      ) : null}

      <p className="hint page-footnote">{t("audit.auditEventsAreAppendOnlyPasswordsTokens")}{' '}</p>
    </div>
  );
}

function EventRow({ row, onOpen }) {
  const { t } = useTranslation();
  const mt = useMetaT();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(null);

  async function loadDetail() {
    if (detail || loadingDetail) return;
    setLoadingDetail(true);
    setDetailError(null);
    try {
      setDetail(await api(`/audit/${row.id}`));
    } catch (error) {
      setDetailError(error.message);
    } finally {
      setLoadingDetail(false);
    }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) loadDetail();
  }

  return (
    <>
      <tr className="clickable-row" onClick={toggle}>
        <td className="expand-cell">
          <button
            type="button"
            className="icon-btn expand-btn"
            aria-label={open ? t('audit.collapseEventDetails') : t('audit.expandEventDetails')}
            aria-expanded={open}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
          >
            {open ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} className="rtl-flip" aria-hidden="true" />}
          </button>
        </td>
        <td>{formatDateTime(row.at)}</td>
        <td>{row.actor_name}</td>
        <td>
          <Badge tone={TONES[row.action] || 'gray'}>{translateAction(t, mt, row.action, row.action_label)}</Badge>
        </td>
        <td>{mt(entityLabel(row.entity))}</td>
        <td>{row.record_id || '—'}</td>
        <td className="truncate">{row.reason || '—'}</td>
      </tr>
      {open ? (
        <tr className="audit-expand">
          <td />
          <td colSpan={6}>
            <div className="audit-expand-body">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onOpen}>{t("audit.openFullDetails")}{' '}</button>
              {loadingDetail ? (
                <p className="hint" role="status">{t("audit.loadingDetails")}</p>
              ) : detailError ? (
                <p className="field-error" role="alert">{detailError}</p>
              ) : (
                <div className="audit-json-grid">
                  <div>
                    <h4>{t("audit.before")}</h4>
                    <pre className="json-block small">{prettyJson(detail?.before)}</pre>
                  </div>
                  <div>
                    <h4>{t("audit.after")}</h4>
                    <pre className="json-block small">{prettyJson(detail?.after)}</pre>
                  </div>
                </div>
              )}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}
