import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ClipboardCheck,
  Plus,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  ArrowLeft,
  Save,
  RefreshCw,
  Search,
  Lock,
  ListChecks,
} from 'lucide-react';
import { api, queryString } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatDateTime, formatQty } from '../utils.js';
import PageHeader from '../components/PageHeader.jsx';
import Badge from '../components/Badge.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Modal from '../components/Modal.jsx';
import RefSelect from '../components/RefSelect.jsx';
import Pagination from '../components/Pagination.jsx';
import { Spinner, TableSkeleton } from '../components/Loading.jsx';

const STATUS_TONES = { draft: 'amber', finalized: 'green' };

export default function StockAuditsPage() {
  const { has } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api('/stock-audits')
      .then((data) => active && setRows(data.rows))
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [reload]);

  const canCreate = has('stock.create');

  useEffect(() => {
    const onCreate = () => {
      if (canCreate) setCreating(true);
    };
    window.addEventListener('lb:quick-create', onCreate);
    return () => window.removeEventListener('lb:quick-create', onCreate);
  }, [canCreate]);

  return (
    <div>
      <PageHeader
        eyebrow="Inventory"
        title="Stock audits"
        subtitle="Start a count, enter physical quantities, review variances and post one auditable adjustment."
        actions={
          canCreate ? (
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
              <Plus size={16} /> Start audit
            </button>
          ) : null
        }
      />

      <div className="table-card">
        {loading ? (
          <TableSkeleton rows={5} cols={7} />
        ) : error ? (
          <div className="error-panel">
            <AlertTriangle size={20} />
            <div>
              <strong>Could not load stock audits</strong>
              <p>{error.message}</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setReload((n) => n + 1)}>
              Try again
            </button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No stock audits yet"
            message="Start an audit to compare system quantities with a physical count."
            action={
              has('stock.create') ? (
                <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
                  <Plus size={16} /> Start audit
                </button>
              ) : null
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Audit</th>
                  <th>Status</th>
                  <th>Scope</th>
                  <th className="num">Lines</th>
                  <th className="num">Counted</th>
                  <th>Variance</th>
                  <th>Created</th>
                  <th className="actions-col">Open</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="clickable-row" onClick={() => navigate(`/stock-audits/${row.id}`)}>
                    <td>
                      <div className="primary-cell">
                        <span>{row.code}</span>
                        <small>{row.created_by_name || 'system'}</small>
                      </div>
                    </td>
                    <td>
                      <Badge tone={STATUS_TONES[row.status] || 'gray'} dot>
                        {row.status}
                      </Badge>
                    </td>
                    <td>{row.scope}</td>
                    <td className="num">{row.line_count}</td>
                    <td className="num">
                      {row.counted_count} / {row.line_count}
                    </td>
                    <td>
                      {row.positive_count || row.negative_count ? (
                        <div className="variance-pills">
                          {row.positive_count ? <Badge tone="green">+{row.positive_count}</Badge> : null}
                          {row.negative_count ? <Badge tone="red">−{row.negative_count}</Badge> : null}
                        </div>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>{formatDateTime(row.created_at)}</td>
                    <td className="actions-col">
                      <Link to={`/stock-audits/${row.id}`} className="btn btn-secondary btn-sm">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <CreateAuditModal open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function CreateAuditModal({ open, onClose }) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const [scope, setScope] = useState('all');
  const [categoryId, setCategoryId] = useState(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open) {
      setScope('all');
      setCategoryId(null);
      setNote('');
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  async function create() {
    if (scope === 'category' && !categoryId) {
      setError('Select a category for this audit.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const data = await api('/stock-audits', {
        method: 'POST',
        body: { scope, category_id: scope === 'category' ? categoryId : null, note: note.trim() || null },
      });
      notify('Stock audit created.');
      onClose();
      navigate(`/stock-audits/${data.audit.id}`);
    } catch (err) {
      setError(err.message);
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Start a stock audit"
      subtitle="A snapshot of system quantities is captured now. Counts can be entered progressively."
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={create} disabled={saving}>
            {saving ? <Loader2 size={16} className="spin" /> : <ClipboardCheck size={16} />}
            {saving ? 'Creating…' : 'Start audit'}
          </button>
        </>
      }
    >
      {error ? (
        <div className="alert alert-error">
          <AlertTriangle size={17} /> {error}
        </div>
      ) : null}
      <label className="field">
        <span className="field-label">Audit scope</span>
        <select value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">All active items</option>
          <option value="category">Items in one category</option>
        </select>
      </label>
      {scope === 'category' ? (
        <label className="field">
          <span className="field-label">Category</span>
          <RefSelect refName="categories" value={categoryId} onChange={setCategoryId} placeholder="Select category" />
        </label>
      ) : null}
      <label className="field">
        <span className="field-label">Note (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Month-end count, aisle 4" />
      </label>
    </Modal>
  );
}

export function StockAuditDetailPage() {
  const { id } = useParams();
  const { has } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [params, setParams] = useState({ page: 1, pageSize: 50, q: '', needs_count: '' });
  const [search, setSearch] = useState('');
  const [counts, setCounts] = useState({});
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [finalizing, setFinalizing] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setParams((current) => ({ ...current, q: search.trim(), page: 1 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api(`/stock-audits/${id}${queryString(params)}`)
      .then((result) => {
        if (!active) return;
        setData(result);
        const next = {};
        for (const line of result.lines) {
          next[line.id] = line.counted_qty === null ? '' : String(line.counted_qty);
        }
        setCounts(next);
      })
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [id, params, reload]);

  const pending = useMemo(() => {
    if (!data) return 0;
    return data.summary.total - data.summary.counted;
  }, [data]);

  async function save() {
    if (saving) return;
    const payload = [];
    for (const line of data.lines) {
      const raw = counts[line.id];
      if (raw === '' || raw === undefined) continue;
      const value = Number(raw);
      if (Number.isNaN(value) || value < 0) {
        notify('Counted quantities must be zero or greater.', 'error');
        return;
      }
      payload.push({ line_id: line.id, counted_qty: value });
    }
    if (!payload.length) {
      notify('Enter at least one physical count.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api(`/stock-audits/${id}/counts`, { method: 'PATCH', body: { counts: payload } });
      notify(`${payload.length} count(s) saved.`);
      setReload((n) => n + 1);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading && !data) return <Spinner label="Loading stock audit…" />;
  if (error && !data) {
    return (
      <div className="error-panel">
        <AlertTriangle size={20} />
        <div>
          <strong>Could not load the stock audit</strong>
          <p>{error.message}</p>
        </div>
        <Link to="/stock-audits" className="btn btn-secondary">
          Back to audits
        </Link>
      </div>
    );
  }

  const audit = data.audit;
  const draft = audit.status === 'draft';
  const canCount = has('stock.create') && draft;
  const canFinalize = has('stock.finalize') && draft;

  return (
    <div>
      <PageHeader
        eyebrow="Stock audit"
        title={audit.code}
        subtitle={`${audit.scope === 'category' ? 'Category audit' : audit.scope === 'selected' ? 'Selected items' : 'All active items'} · started ${formatDateTime(audit.created_at)} by ${audit.created_by_name || 'system'}`}
        backTo="/stock-audits"
        backLabel="Back to stock audits"
        actions={
          <>
            <Badge tone={STATUS_TONES[audit.status] || 'gray'} dot>
              {audit.status}
            </Badge>
            {canFinalize ? (
              <button type="button" className="btn btn-primary" onClick={() => setFinalizing(true)}>
                <Lock size={16} /> Finalize audit
              </button>
            ) : null}
          </>
        }
      />

      {audit.note ? (
        <div className="alert alert-info">
          <ListChecks size={18} />
          <div>
            <strong>Audit note</strong>
            <p>{audit.note}</p>
          </div>
        </div>
      ) : null}

      <div className="audit-summary">
        <div className="audit-stat">
          <span>Lines</span>
          <strong>{data.summary.total}</strong>
        </div>
        <div className="audit-stat">
          <span>Counted</span>
          <strong>{data.summary.counted}</strong>
        </div>
        <div className="audit-stat tone-warning">
          <span>Pending count</span>
          <strong>{pending}</strong>
        </div>
        <div className="audit-stat tone-green">
          <span>Positive variance</span>
          <strong>+{formatQty(data.summary.positive_qty)}</strong>
          <small>{data.summary.positive} line(s)</small>
        </div>
        <div className="audit-stat tone-red">
          <span>Negative variance</span>
          <strong>{formatQty(data.summary.negative_qty)}</strong>
          <small>{data.summary.negative} line(s)</small>
        </div>
        <div className="audit-stat">
          <span>Matched</span>
          <strong>{data.summary.no_variance}</strong>
          <small>zero variance</small>
        </div>
      </div>

      {!draft ? (
        <div className="alert alert-success">
          <CheckCircle2 size={18} />
          <div>
            <strong>Audit finalized</strong>
            <p>
              Finalized {formatDateTime(audit.finalized_at)} by {audit.finalized_by_name || 'system'}. Adjustments are
              visible in each item's stock movements.
            </p>
          </div>
        </div>
      ) : null}

      <div className="toolbar">
        <div className="toolbar-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search item name, code or barcode…"
            aria-label="Search audit lines"
          />
        </div>
        <div className="toolbar-actions">
          <label className="checkbox-row compact">
            <input
              type="checkbox"
              checked={params.needs_count === '1'}
              onChange={(e) =>
                setParams((current) => ({ ...current, needs_count: e.target.checked ? '1' : '', page: 1 }))
              }
            />
            <span>Only uncounted</span>
          </label>
          <button type="button" className="icon-btn" onClick={() => setReload((n) => n + 1)} title="Refresh">
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
          {canCount ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving}>
              {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
              {saving ? 'Saving…' : 'Save counts'}
            </button>
          ) : null}
        </div>
      </div>

      <div className="table-card">
        {loading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : data.lines.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No matching audit lines"
            message="Change the search or uncounted filter."
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table audit-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">System quantity</th>
                  <th className="num">Physical count</th>
                  <th className="num">Variance</th>
                  <th>Adjustment</th>
                </tr>
              </thead>
              <tbody>
                {data.lines.map((line) => {
                  const raw = counts[line.id] ?? '';
                  const variance = raw === '' ? null : Number(raw) - Number(line.system_qty);
                  return (
                    <tr key={line.id}>
                      <td>
                        <Link to={`/items/${line.item_id}`} className="table-link">
                          {line.item_title}
                        </Link>
                        <div className="muted small">
                          {line.manual_code || 'No manual code'} · {line.barcode}
                        </div>
                      </td>
                      <td className="num">{formatQty(line.system_qty)}</td>
                      <td className="num">
                        {canCount ? (
                          <input
                            className="count-input"
                            type="number"
                            min="0"
                            step="0.001"
                            value={raw}
                            onChange={(e) => setCounts((current) => ({ ...current, [line.id]: e.target.value }))}
                            placeholder="—"
                            aria-label={`Physical count for ${line.item_title}`}
                          />
                        ) : (
                          formatQty(line.counted_qty)
                        )}
                      </td>
                      <td className={`num strong ${variance === null ? '' : variance > 0 ? 'text-success' : variance < 0 ? 'text-warning' : ''}`}>
                        {variance === null ? '—' : `${variance > 0 ? '+' : ''}${formatQty(variance)}`}
                      </td>
                      <td>
                        {line.adjustment_movement_id ? (
                          <Badge tone="purple">Movement #{line.adjustment_movement_id}</Badge>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data.total > 0 ? (
          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            pageSize={data.pageSize}
            onPage={(page) => setParams((current) => ({ ...current, page }))}
            onPageSize={(pageSize) => setParams((current) => ({ ...current, pageSize, page: 1 }))}
          />
        ) : null}
      </div>

      {canFinalize ? (
        <FinalizeModal
          open={finalizing}
          pending={pending}
          audit={audit}
          total={data.summary.total}
          onClose={() => setFinalizing(false)}
          onDone={(result) => {
            setFinalizing(false);
            setData(result);
            setReload((n) => n + 1);
            notify('Stock audit finalized and adjustments posted.');
          }}
        />
      ) : null}
    </div>
  );
}

function FinalizeModal({ open, pending, audit, total, onClose, onDone }) {
  const { notify } = useToast();
  const [useSystem, setUseSystem] = useState(false);
  const [note, setNote] = useState(audit.note || '');
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open) {
      setUseSystem(false);
      setNote(audit.note || '');
      setConfirmed(false);
      setError(null);
    }
  }, [open, audit.note]);

  if (!open) return null;

  async function finalize() {
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    try {
      const result = await api(`/stock-audits/${audit.id}/finalize`, {
        method: 'POST',
        body: { uncounted_as_system: pending > 0 ? useSystem : true, note: note.trim() || null },
      });
      onDone(result);
    } catch (err) {
      setError(err.message);
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Finalize stock audit"
      subtitle="Finalizing posts stock adjustments and cannot be undone from this screen."
      size="lg"
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={finalize} disabled={saving || !confirmed}>
            {saving ? <Loader2 size={16} className="spin" /> : <Lock size={16} />}
            {saving ? 'Finalizing…' : 'Finalize audit'}
          </button>
        </>
      }
    >
      {error ? (
        <div className="alert alert-error">
          <AlertTriangle size={17} /> {error}
        </div>
      ) : null}
      <div className="preview-count">
        <span>Audit lines</span>
        <strong>{total}</strong>
      </div>
      {pending ? (
        <>
          <div className="alert alert-warning">
            <AlertTriangle size={18} />
            <div>
              <strong>{pending} line(s) have no physical count.</strong>
              <p>Count them first, or explicitly confirm that the system quantity is accepted for those items.</p>
            </div>
          </div>
          <label className="checkbox-row">
            <input type="checkbox" checked={useSystem} onChange={(e) => setUseSystem(e.target.checked)} />
            <span>Use system quantities for the {pending} uncounted item(s).</span>
          </label>
        </>
      ) : (
        <div className="alert alert-success">
          <CheckCircle2 size={18} /> All lines have a physical count.
        </div>
      )}
      <label className="field">
        <span className="field-label">Finalization note</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Approval reference or remark" />
      </label>
      <label className="checkbox-row">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>I have reviewed the variances and want to post the stock adjustments.</span>
      </label>
    </Modal>
  );
}
