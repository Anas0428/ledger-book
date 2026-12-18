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

export default function AuditTrailPage() {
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
      notify(`${count.toLocaleString()} audit event(s) exported.`);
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
        eyebrow="System"
        title="Audit trail"
        subtitle="Every create, update, archive, stock movement, price change, account movement, sign-in and backup event."
        actions={
          <button type="button" className="btn btn-secondary" onClick={exportCsv}>
            <Download size={16} aria-hidden="true" /> Export CSV
          </button>
        }
      />

      <div className="toolbar">
        <div className="toolbar-search">
          <Search size={16} aria-hidden="true" />
          <input
            value={filters.q}
            onChange={(e) => update('q', e.target.value)}
            placeholder="Search actor, entity, action or record…"
            aria-label="Search audit trail"
          />
        </div>
        <div className="toolbar-actions">
          <Badge tone={activeFilters ? 'blue' : 'gray'}>
            <Filter size={13} aria-hidden="true" /> {activeFilters} active filter(s)
          </Badge>
          <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>
            Reset
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setReload((n) => n + 1)}
            title="Refresh"
            aria-label="Refresh audit trail"
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </div>

      <section className="panel">
        <div className="filter-grid audit-filter-grid">
          <label className="field">
            <span className="field-label">Entity</span>
            <select value={filters.entity} onChange={(e) => update('entity', e.target.value)}>
              <option value="">All entities</option>
              {facets.entities.map((entity) => (
                <option key={entity} value={entity}>
                  {entity}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Action</span>
            <select value={filters.action} onChange={(e) => update('action', e.target.value)}>
              <option value="">All actions</option>
              {facets.actions.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Actor</span>
            <select value={filters.actor_id} onChange={(e) => update('actor_id', e.target.value)}>
              <option value="">All users</option>
              {facets.actors.map((actor) => (
                <option key={actor.actor_id} value={actor.actor_id}>
                  {actor.actor_name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">From</span>
            <input type="date" value={filters.from} onChange={(e) => update('from', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">To</span>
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
              <strong>Could not load the audit trail</strong>
              <p>{error.message}</p>
            </div>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={History} title="No audit events" message="Events will appear as records are created or changed." />
        ) : (
          <div className="table-scroll">
            <table className="data-table audit-events">
              <thead>
                <tr>
                  <th />
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Record</th>
                  <th>Reason</th>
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
          title={selected.action_label}
          subtitle={`${selected.entity} ${selected.record_id || ''} · ${formatDateTime(selected.at)} · ${selected.actor_name}`}
          size="lg"
          onClose={() => setSelected(null)}
          footer={
            <button type="button" className="btn btn-secondary" onClick={() => setSelected(null)}>
              Close
            </button>
          }
        >
          <div className="audit-detail">
            <div className="audit-meta">
              <div>
                <span>Action</span>
                <strong>{selected.action}</strong>
              </div>
              <div>
                <span>Entity</span>
                <strong>{selected.entity}</strong>
              </div>
              <div>
                <span>Record</span>
                <strong>{selected.record_id || '—'}</strong>
              </div>
              <div>
                <span>Reason</span>
                <strong>{selected.reason || '—'}</strong>
              </div>
            </div>
            <div className="audit-json-grid">
              <div>
                <h3>Before</h3>
                <pre className="json-block">{prettyJson(selected.before)}</pre>
              </div>
              <div>
                <h3>After</h3>
                <pre className="json-block">{prettyJson(selected.after)}</pre>
              </div>
            </div>
          </div>
        </Modal>
      ) : null}

      <p className="hint page-footnote">
        Audit events are append-only. Passwords, tokens and hashes are never included in recorded payloads.
      </p>
    </div>
  );
}

function EventRow({ row, onOpen }) {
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
            aria-label={open ? 'Collapse event details' : 'Expand event details'}
            aria-expanded={open}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
          >
            {open ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
          </button>
        </td>
        <td>{formatDateTime(row.at)}</td>
        <td>{row.actor_name}</td>
        <td>
          <Badge tone={TONES[row.action] || 'gray'}>{row.action_label}</Badge>
        </td>
        <td>{row.entity}</td>
        <td>{row.record_id || '—'}</td>
        <td className="truncate">{row.reason || '—'}</td>
      </tr>
      {open ? (
        <tr className="audit-expand">
          <td />
          <td colSpan={6}>
            <div className="audit-expand-body">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onOpen}>
                Open full details
              </button>
              {loadingDetail ? (
                <p className="hint" role="status">Loading details…</p>
              ) : detailError ? (
                <p className="field-error" role="alert">{detailError}</p>
              ) : (
                <div className="audit-json-grid">
                  <div>
                    <h4>Before</h4>
                    <pre className="json-block small">{prettyJson(detail?.before)}</pre>
                  </div>
                  <div>
                    <h4>After</h4>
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
