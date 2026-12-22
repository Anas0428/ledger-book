import { useTranslation } from 'react-i18next';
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

const STATUS_KEYS = { draft: 'stockAudit.statusDraft', finalized: 'stockAudit.statusFinalized' };

const SCOPE_KEYS = { all: 'stockAudit.scopeAll', category: 'stockAudit.scopeCategory', selected: 'stockAudit.scopeSelected' };

function scopeLabel(t, scope) {
  return SCOPE_KEYS[scope] ? t(SCOPE_KEYS[scope]) : scope;
}

export default function StockAuditsPage() {
  const { t } = useTranslation();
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
        eyebrow={t("stockAudit.inventory")}
        title={t("stockAudit.stockAudits")}
        subtitle={t("stockAudit.startACountEnterPhysicalQuantitiesReview")}
        actions={
          canCreate ? (
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
              <Plus size={16} />{' '}{t("stockAudit.startAudit")}{' '}</button>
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
              <strong>{t("stockAudit.couldNotLoadStockAudits")}</strong>
              <p>{error.message}</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setReload((n) => n + 1)}>{t("stockAudit.tryAgain")}{' '}</button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title={t("stockAudit.noStockAuditsYet")}
            message={t("stockAudit.startAnAuditToCompareSystemQuantities")}
            action={
              has('stock.create') ? (
                <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
                  <Plus size={16} />{' '}{t("stockAudit.startAudit")}{' '}</button>
              ) : null
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("stockAudit.audit")}</th>
                  <th>{t("stockAudit.status")}</th>
                  <th>{t("stockAudit.scope")}</th>
                  <th className="num">{t("stockAudit.lines")}</th>
                  <th className="num">{t("stockAudit.counted")}</th>
                  <th>{t("stockAudit.variance")}</th>
                  <th>{t("stockAudit.created")}</th>
                  <th className="actions-col">{t("stockAudit.open")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="clickable-row" onClick={() => navigate(`/stock-audits/${row.id}`)}>
                    <td>
                      <div className="primary-cell">
                        <span>{row.code}</span>
                        <small>{row.created_by_name || t('common.system')}</small>
                      </div>
                    </td>
                    <td>
                      <Badge tone={STATUS_TONES[row.status] || 'gray'} dot>
                        {STATUS_KEYS[row.status] ? t(STATUS_KEYS[row.status]) : row.status}
                      </Badge>
                    </td>
                    <td>{scopeLabel(t, row.scope)}</td>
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
                      <Link to={`/stock-audits/${row.id}`} className="btn btn-secondary btn-sm">{t("stockAudit.open")}{' '}</Link>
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
  const { t } = useTranslation();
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
      setError(t('stockAudit.selectCategoryError'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const data = await api('/stock-audits', {
        method: 'POST',
        body: { scope, category_id: scope === 'category' ? categoryId : null, note: note.trim() || null },
      });
      notify(t('stockAudit.auditCreated'));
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
      title={t("stockAudit.startAStockAudit")}
      subtitle={t("stockAudit.aSnapshotOfSystemQuantitiesIsCaptured")}
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>{t("stockAudit.cancel")}{' '}</button>
          <button type="button" className="btn btn-primary" onClick={create} disabled={saving}>
            {saving ? <Loader2 size={16} className="spin" /> : <ClipboardCheck size={16} />}
            {saving ? t('stockAudit.creating') : t('stockAudit.startAudit')}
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
        <span className="field-label">{t("stockAudit.auditScope")}</span>
        <select value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">{t("stockAudit.allActiveItems")}</option>
          <option value="category">{t("stockAudit.itemsInOneCategory")}</option>
        </select>
      </label>
      {scope === 'category' ? (
        <label className="field">
          <span className="field-label">{t("stockAudit.category")}</span>
          <RefSelect refName="categories" value={categoryId} onChange={setCategoryId} placeholder={t("stockAudit.selectCategory")} />
        </label>
      ) : null}
      <label className="field">
        <span className="field-label">{t("stockAudit.noteOptional")}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("stockAudit.eGMonthEndCountAisle4")} />
      </label>
    </Modal>
  );
}

export function StockAuditDetailPage() {
  const { t } = useTranslation();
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
        notify(t('stockAudit.countsZeroOrGreater'), 'error');
        return;
      }
      payload.push({ line_id: line.id, counted_qty: value });
    }
    if (!payload.length) {
      notify(t('stockAudit.enterAtLeastOneCount'), 'error');
      return;
    }
    setSaving(true);
    try {
      await api(`/stock-audits/${id}/counts`, { method: 'PATCH', body: { counts: payload } });
      notify(t('stockAudit.countsSaved', { count: payload.length }));
      setReload((n) => n + 1);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading && !data) return <Spinner label={t("stockAudit.loadingStockAudit")} />;
  if (error && !data) {
    return (
      <div className="error-panel">
        <AlertTriangle size={20} />
        <div>
          <strong>{t("stockAudit.couldNotLoadTheStockAudit")}</strong>
          <p>{error.message}</p>
        </div>
        <Link to="/stock-audits" className="btn btn-secondary">{t("stockAudit.backToAudits")}{' '}</Link>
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
        eyebrow={t("stockAudit.stockAudit")}
        title={audit.code}
        subtitle={t('stockAudit.startedBy', {
          scope: scopeLabel(t, audit.scope),
          date: formatDateTime(audit.created_at),
          name: audit.created_by_name || t('common.system'),
        })}
        backTo="/stock-audits"
        backLabel={t('stockAudit.backToStockAudits')}
        actions={
          <>
            <Badge tone={STATUS_TONES[audit.status] || 'gray'} dot>
              {STATUS_KEYS[audit.status] ? t(STATUS_KEYS[audit.status]) : audit.status}
            </Badge>
            {canFinalize ? (
              <button type="button" className="btn btn-primary" onClick={() => setFinalizing(true)}>
                <Lock size={16} />{' '}{t("stockAudit.finalizeAudit")}{' '}</button>
            ) : null}
          </>
        }
      />

      {audit.note ? (
        <div className="alert alert-info">
          <ListChecks size={18} />
          <div>
            <strong>{t("stockAudit.auditNote")}</strong>
            <p>{audit.note}</p>
          </div>
        </div>
      ) : null}

      <div className="audit-summary">
        <div className="audit-stat">
          <span>{t("stockAudit.lines")}</span>
          <strong>{data.summary.total}</strong>
        </div>
        <div className="audit-stat">
          <span>{t("stockAudit.counted")}</span>
          <strong>{data.summary.counted}</strong>
        </div>
        <div className="audit-stat tone-warning">
          <span>{t("stockAudit.pendingCount")}</span>
          <strong>{pending}</strong>
        </div>
        <div className="audit-stat tone-green">
          <span>{t("stockAudit.positiveVariance")}</span>
          <strong>+{formatQty(data.summary.positive_qty)}</strong>
          <small>{data.summary.positive}{' '}{t("stockAudit.lineS")}</small>
        </div>
        <div className="audit-stat tone-red">
          <span>{t("stockAudit.negativeVariance")}</span>
          <strong>{formatQty(data.summary.negative_qty)}</strong>
          <small>{data.summary.negative}{' '}{t("stockAudit.lineS")}</small>
        </div>
        <div className="audit-stat">
          <span>{t("stockAudit.matched")}</span>
          <strong>{data.summary.no_variance}</strong>
          <small>{t("stockAudit.zeroVariance")}</small>
        </div>
      </div>

      {!draft ? (
        <div className="alert alert-success">
          <CheckCircle2 size={18} />
          <div>
            <strong>{t("stockAudit.auditFinalized")}</strong>
            <p>{t("stockAudit.finalized")}{' '}{formatDateTime(audit.finalized_at)}{' '}{t("stockAudit.by")}{' '}{audit.finalized_by_name || t('common.system')}{t("stockAudit.adjustmentsAreVisibleInEachItemsStock")}{' '}</p>
          </div>
        </div>
      ) : null}

      <div className="toolbar">
        <div className="toolbar-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("stockAudit.searchItemNameCodeOrBarcode")}
            aria-label={t("stockAudit.searchAuditLines")}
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
            <span>{t("stockAudit.onlyUncounted")}</span>
          </label>
          <button type="button" className="icon-btn" onClick={() => setReload((n) => n + 1)} title={t("stockAudit.refresh")}>
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
          {canCount ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving}>
              {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
              {saving ? t('stockAudit.savingEllipsis') : t('stockAudit.saveCounts')}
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
            title={t("stockAudit.noMatchingAuditLines")}
            message={t("stockAudit.changeTheSearchOrUncountedFilter")}
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table audit-table">
              <thead>
                <tr>
                  <th>{t("stockAudit.item")}</th>
                  <th className="num">{t("stockAudit.systemQuantity")}</th>
                  <th className="num">{t("stockAudit.physicalCount")}</th>
                  <th className="num">{t("stockAudit.variance")}</th>
                  <th>{t("stockAudit.adjustment")}</th>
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
                          {line.manual_code || t('reports.noManualCode')} · {line.barcode}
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
                            aria-label={t('stockAudit.physicalCountFor', { item: line.item_title })}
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
                          <Badge tone="purple">{t("stockAudit.movement")}{line.adjustment_movement_id}</Badge>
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
            notify(t('stockAudit.finalizedPosted'));
          }}
        />
      ) : null}
    </div>
  );
}

function FinalizeModal({ open, pending, audit, total, onClose, onDone }) {
  const { t } = useTranslation();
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
      title={t("stockAudit.finalizeStockAudit")}
      subtitle={t("stockAudit.finalizingPostsStockAdjustmentsAndCannotBe")}
      size="lg"
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>{t("stockAudit.cancel")}{' '}</button>
          <button type="button" className="btn btn-primary" onClick={finalize} disabled={saving || !confirmed}>
            {saving ? <Loader2 size={16} className="spin" /> : <Lock size={16} />}
            {saving ? t('stockAudit.finalizingEllipsis') : t('stockAudit.finalizeAudit')}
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
        <span>{t("stockAudit.auditLines")}</span>
        <strong>{total}</strong>
      </div>
      {pending ? (
        <>
          <div className="alert alert-warning">
            <AlertTriangle size={18} />
            <div>
              <strong>{pending}{' '}{t("stockAudit.lineSHaveNoPhysicalCount")}</strong>
              <p>{t("stockAudit.countThemFirstOrExplicitlyConfirmThat")}</p>
            </div>
          </div>
          <label className="checkbox-row">
            <input type="checkbox" checked={useSystem} onChange={(e) => setUseSystem(e.target.checked)} />
            <span>{t("stockAudit.useSystemQuantitiesForThe")}{' '}{pending}{' '}{t("stockAudit.uncountedItemS")}</span>
          </label>
        </>
      ) : (
        <div className="alert alert-success">
          <CheckCircle2 size={18} />{' '}{t("stockAudit.allLinesHaveAPhysicalCount")}{' '}</div>
      )}
      <label className="field">
        <span className="field-label">{t("stockAudit.finalizationNote")}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("stockAudit.approvalReferenceOrRemark")} />
      </label>
      <label className="checkbox-row">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>{t("stockAudit.iHaveReviewedTheVariancesAndWant")}</span>
      </label>
    </Modal>
  );
}
