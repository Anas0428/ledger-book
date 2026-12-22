import { useTranslation } from 'react-i18next';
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
import { useMetaT } from '../i18n/meta.js';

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
  const { t } = useTranslation();
  const mt = useMetaT();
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
      setFormError(t('items.nonZeroQuantity'));
      return;
    }
    if (reason.trim().length < 3) {
      setFormError(t('items.reasonAtLeast3'));
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await api(`/items/${record.id}/stock-adjust`, {
        method: 'POST',
        body: { qty_change: value, reason: reason.trim() },
      });
      notify(t('items.stockAdjustedRecorded'));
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
              <ArrowLeftRight size={17} />{' '}{t("items.stockAdjustment")}{' '}</h2>
            <p>{t("items.movementsAreIdentifiedAuditableAndNeverSilently")}</p>
          </div>
          <div className="stock-figure">
            <span>{t("items.currentStock")}</span>
            <strong>{formatQty(record.stock_qty)}</strong>
          </div>
        </div>
        {!canAdjust ? (
          <div className="alert alert-warning">
            <AlertCircle size={18} />{' '}{t("items.yourRoleCannotAdjustStock")}{' '}</div>
        ) : (
          <form className="adjust-form" onSubmit={adjust}>
            <label className="field">
              <span className="field-label">{t("items.quantityChange")}</span>
              <input
                type="number"
                step="0.001"
                value={qty}
                onChange={(e) => {
                  setQty(e.target.value);
                  setFormError(null);
                }}
                placeholder={t("items.eG10Or3")}
              />
              <span className="hint">{t("items.positiveValuesIncreaseStockNegativeValuesDecrease")}</span>
            </label>
            <label className="field">
              <span className="field-label">{t("items.reason")}</span>
              <input
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setFormError(null);
                }}
                placeholder={t("items.purchaseReceiptDamageCorrection")}
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <ArrowLeftRight size={16} />}
              {saving ? t('items.posting') : t('items.postAdjustment')}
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
                <History size={17} />{' '}{t("items.stockMovements")}{' '}</h2>
              <p>{t("items.latest200MovementsForThisItem")}</p>
            </div>
            <button type="button" className="icon-btn" onClick={() => onChanged()} title={t("items.refresh")}>
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
            </button>
          </div>
          {loading ? (
            <p className="panel-empty">{t("items.loadingMovements")}</p>
          ) : error ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {error.message}
            </div>
          ) : !history?.movements?.length ? (
            <p className="panel-empty">{t("items.noStockMovementsRecorded")}</p>
          ) : (
            <div className="table-scroll compact-scroll">
              <table className="data-table compact">
                <thead>
                  <tr>
                    <th>{t("items.when")}</th>
                    <th>{t("items.source")}</th>
                    <th className="num">{t("items.change")}</th>
                    <th className="num">{t("items.after")}</th>
                    <th>{t("items.reason")}</th>
                    <th>{t("items.user")}</th>
                  </tr>
                </thead>
                <tbody>
                  {history.movements.map((movement) => (
                    <tr key={movement.id}>
                      <td>{formatDateTime(movement.created_at)}</td>
                      <td>
                        <Badge tone={movement.source === 'audit' ? 'purple' : movement.source === 'opening' ? 'blue' : 'gray'}>
                          {mt(movement.source)}
                        </Badge>
                      </td>
                      <td className={`num ${Number(movement.qty_change) < 0 ? 'text-warning' : 'text-success'} strong`}>
                        {Number(movement.qty_change) > 0 ? '+' : ''}
                        {formatQty(movement.qty_change)}
                      </td>
                      <td className="num">{formatQty(movement.qty_after)}</td>
                      <td>{movement.reason || '—'}</td>
                      <td>{movement.user_name || t('common.system')}</td>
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
                <TrendingUp size={17} />{' '}{t("items.priceHistory")}{' '}</h2>
              <p>{t("items.beforeAfterValuesRecordedWhenPricesChange")}</p>
            </div>
          </div>
          {loading ? (
            <p className="panel-empty">{t("items.loadingPriceHistory")}</p>
          ) : !history?.prices?.length ? (
            <p className="panel-empty">{t("items.noPriceChangesRecordedForThisItem")}</p>
          ) : (
            <ul className="price-history">
              {history.prices.map((entry) => (
                <li key={entry.id}>
                  <div className="price-history-head">
                    <strong>{formatDateTime(entry.created_at)}</strong>
                    <span>{entry.user_name || t('common.system')}</span>
                  </div>
                  <div className="price-values">
                    {entry.before && entry.after
                      ? Object.keys(entry.after).map((key) => (
                          <span key={key} className="price-chip">
                            {mt(key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()))}:{' '}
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
        <Link to="/reports/demand" className="btn btn-ghost btn-sm">{t("items.viewDemandList")}{' '}</Link>
        <Link to="/stock-audits" className="btn btn-ghost btn-sm">{t("items.stockAudits")}{' '}</Link>
        <Link to="/items" className="btn btn-ghost btn-sm">{t("items.backToItems")}{' '}</Link>
      </div>
    </div>
  );
}
