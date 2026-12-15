import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeftRight, History, Loader2, AlertCircle, TrendingUp, RefreshCw } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import ResourceForm from '../components/ResourceForm.jsx';
import Badge from '../components/Badge.jsx';
import { formatDateTime, formatMoney, formatQty } from '../utils.js';

export default function ItemFormPage() {
  const { id } = useParams();
  const [reload, setReload] = useState(0);

  return (
    <ResourceForm
      resourceKey="items"
      basePath="/items"
      recordId={id ? Number(id) : null}
      reloadToken={reload}
      footer={({ record }) =>
        record?.id ? <ItemExtras record={record} onChanged={() => setReload((n) => n + 1)} /> : null
      }
    />
  );
}

function ItemExtras({ record, onChanged }) {
  const { has } = useAuth();
  const { settings } = useMeta();
  const { notify } = useToast();
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const currency = settings.currency || 'PKR';
  const canAdjust = has('stock.create') || has('masters.write');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api(`/items/${record.id}/history`)
      .then((data) => active && setHistory(data))
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [record.id, record.stock_qty]);

  async function adjust(event) {
    event.preventDefault();
    if (saving) return;
    const value = Number(qty);
    if (!value) {
      setFormError('Enter a non-zero quantity change.');
      return;
    }
    if (reason.trim().length < 3) {
      setFormError('Enter a reason of at least 3 characters.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await api(`/items/${record.id}/stock-adjust`, {
        method: 'POST',
        body: { qty_change: value, reason: reason.trim() },
      });
      notify('Stock adjusted and recorded in the audit trail.');
      setQty('');
      setReason('');
      onChanged();
    } catch (err) {
      setFormError(err.message);
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="detail-stack">
      <section className="panel stock-panel">
        <div className="panel-head">
          <div>
            <h2>
              <ArrowLeftRight size={17} /> Stock adjustment
            </h2>
            <p>Movements are identified, auditable and never silently overwrite history.</p>
          </div>
          <div className="stock-figure">
            <span>Current stock</span>
            <strong>{formatQty(record.stock_qty)}</strong>
          </div>
        </div>
        {!canAdjust ? (
          <div className="alert alert-warning">
            <AlertCircle size={18} /> Your role cannot adjust stock.
          </div>
        ) : (
          <form className="adjust-form" onSubmit={adjust}>
            <label className="field">
              <span className="field-label">Quantity change</span>
              <input
                type="number"
                step="0.001"
                value={qty}
                onChange={(e) => {
                  setQty(e.target.value);
                  setFormError(null);
                }}
                placeholder="e.g. 10 or -3"
              />
              <span className="hint">Positive values increase stock; negative values decrease it.</span>
            </label>
            <label className="field">
              <span className="field-label">Reason</span>
              <input
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setFormError(null);
                }}
                placeholder="Purchase receipt, damage, correction…"
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <ArrowLeftRight size={16} />}
              {saving ? 'Posting…' : 'Post adjustment'}
            </button>
          </form>
        )}
        {formError ? <div className="field-error">{formError}</div> : null}
      </section>

      <div className="detail-columns">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>
                <History size={17} /> Stock movements
              </h2>
              <p>Latest 200 movements for this item.</p>
            </div>
            <button type="button" className="icon-btn" onClick={() => onChanged()} title="Refresh">
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
            </button>
          </div>
          {loading ? (
            <p className="panel-empty">Loading movements…</p>
          ) : error ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {error.message}
            </div>
          ) : !history?.movements?.length ? (
            <p className="panel-empty">No stock movements recorded.</p>
          ) : (
            <div className="table-scroll compact-scroll">
              <table className="data-table compact">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Source</th>
                    <th className="num">Change</th>
                    <th className="num">After</th>
                    <th>Reason</th>
                    <th>User</th>
                  </tr>
                </thead>
                <tbody>
                  {history.movements.map((movement) => (
                    <tr key={movement.id}>
                      <td>{formatDateTime(movement.created_at)}</td>
                      <td>
                        <Badge tone={movement.source === 'audit' ? 'purple' : movement.source === 'opening' ? 'blue' : 'gray'}>
                          {movement.source}
                        </Badge>
                      </td>
                      <td className={`num ${Number(movement.qty_change) < 0 ? 'text-warning' : 'text-success'} strong`}>
                        {Number(movement.qty_change) > 0 ? '+' : ''}
                        {formatQty(movement.qty_change)}
                      </td>
                      <td className="num">{formatQty(movement.qty_after)}</td>
                      <td>{movement.reason || '—'}</td>
                      <td>{movement.user_name || 'system'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>
                <TrendingUp size={17} /> Price history
              </h2>
              <p>Before/after values recorded when prices change.</p>
            </div>
          </div>
          {loading ? (
            <p className="panel-empty">Loading price history…</p>
          ) : !history?.prices?.length ? (
            <p className="panel-empty">No price changes recorded for this item.</p>
          ) : (
            <ul className="price-history">
              {history.prices.map((entry) => (
                <li key={entry.id}>
                  <div className="price-history-head">
                    <strong>{formatDateTime(entry.created_at)}</strong>
                    <span>{entry.user_name || 'system'}</span>
                  </div>
                  <div className="price-values">
                    {entry.before && entry.after
                      ? Object.keys(entry.after).map((key) => (
                          <span key={key} className="price-chip">
                            {key.replace(/_/g, ' ')}:{' '}
                            <strong>
                              {formatMoney(entry.before[key], currency)} → {formatMoney(entry.after[key], currency)}
                            </strong>
                          </span>
                        ))
                      : '—'}
                  </div>
                  {entry.reason ? <p className="hint">{entry.reason}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="panel-links">
        <Link to="/reports/demand" className="btn btn-ghost btn-sm">
          View demand list
        </Link>
        <Link to="/stock-audits" className="btn btn-ghost btn-sm">
          Stock audits
        </Link>
        <Link to="/items" className="btn btn-ghost btn-sm">
          Back to items
        </Link>
      </div>
    </div>
  );
}
