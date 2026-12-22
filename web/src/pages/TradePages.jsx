import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Download,
  Edit3,
  Eye,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api, download, queryString } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { Spinner } from '../components/Loading.jsx';
import { formatDate, formatDateTime, formatMoney, formatQty, todayInput } from '../utils.js';
import { currentLanguage } from '../i18n/index.js';

const STATUS_KEYS = {
  finalized: 'trade.statusFinalized',
  cancelled: 'trade.statusCancelled',
};

const SOURCE_KEYS = {
  sale: 'ledger.sourceSale',
  purchase: 'ledger.sourcePurchase',
  opening: 'ledger.sourceOpening',
  opening_adjustment: 'ledger.sourceOpeningAdjustment',
  manual: 'ledger.sourceManual',
  reversal: 'ledger.sourceReversal',
  sale_cancel: 'ledger.sourceSaleCancel',
  purchase_cancel: 'ledger.sourcePurchaseCancel',
};

function statusLabel(t, status) {
  return STATUS_KEYS[status] ? t(STATUS_KEYS[status]) : status;
}

function sourceLabel(t, source) {
  const key = SOURCE_KEYS[String(source || '').toLowerCase()];
  return key ? t(key) : source;
}

function docMeta(docType, t) {
  if (docType === 'purchase') {
    return {
      plural: 'purchases',
      singular: t('trade.purchaseNoun'),
      title: t('trade.purchaseSlips'),
      singularTitle: t('trade.purchaseTitle'),
      eyebrow: t('trade.purchaseWorkflow'),
      subtitle: t('trade.purchaseSlipsSubtitle'),
      partyEndpoint: '/suppliers',
      partyLabel: t('trade.supplier'),
      rateLabel: t('trade.unitCost'),
      priceKey: 'purchase_price',
      writePerm: 'purchases.write',
      readPerm: 'purchases.read',
      backLabel: t('trade.backToPurchases'),
    };
  }
  return {
    plural: 'sales',
    singular: t('trade.saleNoun'),
    title: t('trade.salesSlips'),
    singularTitle: t('trade.saleTitle'),
    eyebrow: t('trade.salesWorkflow'),
    subtitle: t('trade.salesSlipsSubtitle'),
    partyEndpoint: '/customers',
    partyLabel: t('trade.customerLabel'),
    rateLabel: t('trade.unitPrice'),
    priceKey: 'sale_price',
    writePerm: 'sales.write',
    readPerm: 'sales.read',
    backLabel: t('trade.backToSales'),
  };
}

function blankLine() {
  return { item_id: '', description: '', qty: '1', unit: '', rate: '', discount: '' };
}

function numberValue(value) {
  const n = Number(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function computeTotals(lines, taxTotal, additionalCharges) {
  let subtotal = 0;
  let discount = 0;
  const lineTotals = lines.map((line) => {
    const gross = numberValue(line.qty) * numberValue(line.rate);
    const disc = Math.min(gross, Math.max(0, numberValue(line.discount)));
    subtotal += gross;
    discount += disc;
    return gross - disc;
  });
  const tax = numberValue(taxTotal);
  const extra = numberValue(additionalCharges);
  return { subtotal, discount, tax, extra, total: subtotal - discount + tax + extra, lineTotals };
}

function TradeListPage({ docType }) {
  const { t } = useTranslation();
  const meta = docMeta(docType, t);
  const { has } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api(
      `/${meta.plural}${queryString({
        q: debouncedQuery,
        status,
        from,
        to,
        page,
        pageSize,
      })}`,
    )
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [meta.plural, debouncedQuery, status, from, to, page, pageSize, reloadKey, notify]);

  const canWrite = has(meta.writePerm);

  useEffect(() => {
    const onCreate = () => {
      if (canWrite) setCreating(true);
    };
    window.addEventListener('lb:quick-create', onCreate);
    return () => window.removeEventListener('lb:quick-create', onCreate);
  }, [canWrite]);

  return (
    <div>
      <PageHeader
        eyebrow={meta.eyebrow}
        title={meta.title}
        subtitle={meta.subtitle}
        actions={
          <div className="header-buttons">
            {canWrite ? (
              <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
                <Plus size={16} />{' '}{t("trade.new")}{' '}{meta.singular}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} />{' '}{t("trade.refresh")}{' '}</button>
          </div>
        }
      />

      {error ? (
        <div className="alert alert-error">
          <AlertCircle size={17} /> {error.message}
        </div>
      ) : null}

      <div className="table-card">
        <div className="toolbar">
          <div className="toolbar-search">
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t('trade.searchPlaceholder', { noun: meta.singular, party: meta.partyLabel.toLowerCase() })}
            />
          </div>
          <div className="toolbar-actions">
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label={t("trade.status")}
            >
              <option value="">{t("trade.allStatuses")}</option>
              <option value="finalized">{t("trade.finalized")}</option>
              <option value="cancelled">{t("trade.cancelled")}</option>
            </select>
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              aria-label={t("trade.fromDate")}
            />
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              aria-label={t("trade.toDate")}
            />
          </div>
        </div>

        {loading && !data ? (
          <Spinner label={t('trade.loadingTitle', { title: meta.title.toLowerCase() })} />
        ) : !data?.rows?.length ? (
          <EmptyState
            title={t('trade.noTitle', { title: meta.title.toLowerCase() })}
            message={canWrite
                ? t('trade.createFirst', { noun: meta.singular })
                : t('trade.noDocumentsMatch')
            }
            action={
              canWrite ? (
                <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
                  <Plus size={16} />{' '}{t("trade.new")}{' '}{meta.singular}
                </button>
              ) : null
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("trade.number")}</th>
                  <th>{t("trade.date")}</th>
                  <th>{meta.partyLabel}</th>
                  <th className="num">{t("trade.total")}</th>
                  <th>{t("trade.status")}</th>
                  <th>{t("trade.slip")}</th>
                  <th className="num">{t("trade.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link to={`/${meta.plural}/${row.id}`} className="table-link">
                        {row.number}
                      </Link>
                    </td>
                    <td>{formatDate(row.document_date)}</td>
                    <td>{row.party_name || '-'}</td>
                    <td className="num strong">{formatMoney(row.total)}</td>
                    <td>
                      <Badge tone={row.status === 'cancelled' ? 'red' : 'green'}>{statusLabel(t, row.status)}</Badge>
                    </td>
                    <td>
                      {row.slip_no ? (
                        <div>
                          <strong className="mono small">{row.slip_no}</strong>
                          <div>
                            <Badge tone={row.slip_status === 'cancelled' ? 'red' : 'blue'}>{statusLabel(t, row.slip_status)}</Badge>
                          </div>
                        </div>
                      ) : (
                        <span className="muted small">{t("trade.notGenerated")}</span>
                      )}
                    </td>
                    <td className="num">
                      <div className="row-actions">
                        <Link to={`/${meta.plural}/${row.id}`} className="btn btn-secondary btn-sm">
                          <Eye size={14} />{' '}{t("trade.detail")}{' '}</Link>
                        {(row.can_edit ?? canWrite) ? (
                          <Link
                            to={`/${meta.plural}/${row.id}?edit=1`}
                            className="btn btn-secondary btn-sm"
                          >
                            <Edit3 size={14} />{' '}{t("trade.edit")}{' '}</Link>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data?.total > 0 ? (
          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            pageSize={data.pageSize}
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        ) : null}
      </div>

      {creating ? (
        <TradeCreateModal
          docType={docType}
          meta={meta}
          onClose={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false);
            if (created.slip_error) {
              notify(t('trade.savedSlipFailed', { error: created.slip_error }), 'error');
            } else {
              notify(t('trade.savedWithSlip', { type: meta.singularTitle }));
            }
            navigate(`/${meta.plural}/${created.transaction.id}`);
          }}
        />
      ) : null}
    </div>
  );
}

function TradeCreateModal({ docType, meta, onClose, onCreated, onSaved = null, initial = null }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const editMode = Boolean(initial?.transaction?.id);
  const [parties, setParties] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [partyId, setPartyId] = useState(
    initial ? String(initial.transaction?.[docType === 'sale' ? 'customer_id' : 'supplier_id'] ?? '') : '',
  );
  const [documentDate, setDocumentDate] = useState(
    initial?.transaction?.document_date ? String(initial.transaction.document_date).slice(0, 10) : todayInput(),
  );
  const [notes, setNotes] = useState(initial?.transaction?.notes || '');
  const [taxTotal, setTaxTotal] = useState(
    initial?.transaction ? String(initial.transaction.tax_total ?? '') : '',
  );
  const [additionalCharges, setAdditionalCharges] = useState(
    initial?.transaction ? String(initial.transaction.additional_charges ?? '') : '',
  );
  const [lines, setLines] = useState(
    initial?.lines?.length
      ? initial.lines.map((line) => ({
          item_id: String(line.item_id ?? ''),
          description: line.description || '',
          qty: String(line.qty ?? '1'),
          unit: line.unit || '',
          rate: String((line.unit_price ?? line.unit_cost) ?? ''),
          discount: String(line.discount ?? ''),
        }))
      : [blankLine()],
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      api(`${meta.partyEndpoint}?pageSize=200${editMode ? '&include_archived=1' : ''}`),
      api(`/items?pageSize=200${editMode ? '&include_archived=1' : ''}`),
    ])
      .then(([partyData, itemData]) => {
        if (!active) return;
        const loadedParties = partyData.rows || [];
        if (
          initial?.party?.id &&
          !loadedParties.some((party) => String(party.id) === String(initial.party.id))
        ) {
          loadedParties.push(initial.party);
        }
        setParties(loadedParties);
        setItems(itemData.rows || []);
      })
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [meta.partyEndpoint, editMode, initial?.party]);

  const totals = useMemo(() => computeTotals(lines, taxTotal, additionalCharges), [lines, taxTotal, additionalCharges]);

  function updateLine(index, patch) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function selectItem(index, itemId) {
    const item = items.find((i) => String(i.id) === String(itemId));
    if (!item) {
      updateLine(index, { item_id: itemId });
      return;
    }
    updateLine(index, {
      item_id: itemId,
      description: item.title || '',
      unit: item.measure_id_label || '',
      rate: item[meta.priceKey] ?? '',
    });
  }

  function payload() {
    return {
      ...(editMode ? { id: initial.transaction.id } : {}),
      party_id: partyId ? Number(partyId) : null,
      document_date: documentDate,
      notes: notes.trim() || null,
      tax_total: numberValue(taxTotal),
      additional_charges: numberValue(additionalCharges),
      lines: lines.map((line) => ({
        item_id: line.item_id ? Number(line.item_id) : null,
        description: line.description,
        unit: line.unit,
        qty: numberValue(line.qty),
        unit_price: numberValue(line.rate),
        unit_cost: numberValue(line.rate),
        discount: numberValue(line.discount),
      })),
    };
  }

  async function previewDraft() {
    setError(null);
    try {
      const res = await fetch(`/api/${meta.plural}/preview?lang=${currentLanguage()}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'gtex',
        },
        body: JSON.stringify(payload()),
      });
      if (!res.ok) {
        let message = t('trade.previewFailed', { status: res.status });
        try {
          const body = await res.json();
          message = body.error || message;
        } catch {
          /* ignore */
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      notify(t('trade.draftPreviewOpened'));
    } catch (err) {
      setError(err);
      notify(err.message, 'error');
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setFieldErrors({});
    try {
      const result = await api(
        `${editMode ? `/${meta.plural}/${initial.transaction.id}` : `/${meta.plural}`}${queryString({ lang: currentLanguage() })}`,
        { method: editMode ? 'PUT' : 'POST', body: payload() },
      );
      if (onSaved) onSaved(result);
      else onCreated(result);
    } catch (err) {
      setError(err);
      setFieldErrors(err.fields || {});
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Modal title={editMode ? t('trade.editNounTitle', { noun: meta.singular }) : t('trade.newNounTitle', { noun: meta.singular })} onClose={onClose} size="lg">
        <Spinner label={t("trade.loadingFormData")} />
      </Modal>
    );
  }

  return (
    <Modal
      title={editMode ? t('trade.editNounNumber', { noun: meta.singular, number: initial.transaction.number }) : t('trade.newNounTitle', { noun: meta.singular })}
      subtitle={editMode ? t('trade.editSubtitle') : t('trade.newSubtitle')}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("trade.cancel")}{' '}</button>
          <button type="button" className="btn btn-secondary" onClick={previewDraft}>
            <Eye size={15} />{' '}{t("trade.previewSlip")}{' '}</button>
          <button type="submit" form="trade-create-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Loader2 size={15} className="spin" /> : editMode ? <Edit3 size={15} /> : <FileText size={15} />}
            {saving ? t('trade.saving') : editMode ? t('trade.saveChanges') : t('trade.saveNoun', { noun: meta.singular })}
          </button>
        </>
      }
    >
      {error ? (
        <div className="alert alert-error">
          <AlertCircle size={17} /> {error.message}
        </div>
      ) : null}
      <form id="trade-create-form" onSubmit={submit}>
        <div className="form-grid two">
          <label className={`field ${fieldErrors.party_id ? 'has-error' : ''}`}>
            <span className="field-label">
              {meta.partyLabel} <em>*</em>
            </span>
            <select value={partyId} onChange={(e) => setPartyId(e.target.value)} required>
              <option value="">{t('trade.selectParty', { party: meta.partyLabel.toLowerCase() })}</option>
              {parties.map((party) => (
                <option key={party.id} value={party.id}>
                  {party.display_name || party.account_title || `${party.first_name || ''} ${party.last_name || ''}`.trim()}
                </option>
              ))}
            </select>
            {fieldErrors.party_id ? <span className="field-error">{fieldErrors.party_id}</span> : null}
          </label>
          <label className={`field ${fieldErrors.document_date ? 'has-error' : ''}`}>
            <span className="field-label">{t("trade.date")}{' '}<em>*</em>
            </span>
            <input type="date" value={documentDate} onChange={(e) => setDocumentDate(e.target.value)} required />
            {fieldErrors.document_date ? <span className="field-error">{fieldErrors.document_date}</span> : null}
          </label>
        </div>

        <div className="panel" style={{ marginTop: 14 }}>
          <div className="panel-head">
            <div>
              <h2>{t("trade.lineItems")}</h2>
              <p>{t("trade.itemQuantityUnit")}{' '}{meta.rateLabel.toLowerCase()}{' '}{t("trade.andDiscount")}</p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLines((c) => [...c, blankLine()])}>
              <Plus size={14} />{' '}{t("trade.addLine")}{' '}</button>
          </div>
          {fieldErrors.lines ? <div className="alert alert-error">{fieldErrors.lines}</div> : null}
          <div className="table-scroll">
            <table className="data-table compact trade-lines-table">
              <thead>
                <tr>
                  <th style={{ minWidth: 190 }}>{t("trade.item")}</th>
                  <th style={{ minWidth: 170 }}>{t("trade.description")}</th>
                  <th style={{ minWidth: 112 }}>{t("trade.qty")}</th>
                  <th style={{ minWidth: 88 }}>{t("trade.unit")}</th>
                  <th style={{ minWidth: 118 }}>{meta.rateLabel}</th>
                  <th style={{ minWidth: 108 }}>{t("trade.discount")}</th>
                  <th className="num">{t("trade.lineTotal")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => (
                  <tr key={index}>
                    <td>
                      <select
                        value={line.item_id}
                        onChange={(e) => selectItem(index, e.target.value)}
                        aria-label={t("trade.item")}
                      >
                        <option value="">{t("trade.selectItem")}</option>
                        {items.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.title}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        value={line.description}
                        onChange={(e) => updateLine(index, { description: e.target.value })}
                        placeholder={t("trade.description")}
                      />
                    </td>
                    <td className="qty-cell">
                      <input
                        className="qty-input"
                        type="number"
                        min="0.001"
                        step="0.001"
                        value={line.qty}
                        onChange={(e) => updateLine(index, { qty: e.target.value })}
                        aria-label={t("trade.quantity")}
                      />
                    </td>
                    <td>
                      <input
                        value={line.unit}
                        onChange={(e) => updateLine(index, { unit: e.target.value })}
                        aria-label={t("trade.unit")}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.rate}
                        onChange={(e) => updateLine(index, { rate: e.target.value })}
                        aria-label={meta.rateLabel}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.discount}
                        onChange={(e) => updateLine(index, { discount: e.target.value })}
                        aria-label={t("trade.discount")}
                      />
                    </td>
                    <td className="num strong">{formatMoney(totals.lineTotals[index] || 0)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm btn-icon-danger"
                        onClick={() => setLines((c) => (c.length > 1 ? c.filter((_, i) => i !== index) : c))}
                        title={t("trade.removeLine")}
                        disabled={lines.length === 1}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="form-grid two" style={{ marginTop: 14 }}>
          <div>
            <label className="field">
              <span className="field-label">{t("trade.taxTotal")}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={taxTotal}
                onChange={(e) => setTaxTotal(e.target.value)}
                placeholder="0.00"
              />
            </label>
            <label className="field">
              <span className="field-label">{t("trade.additionalCharges")}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={additionalCharges}
                onChange={(e) => setAdditionalCharges(e.target.value)}
                placeholder="0.00"
              />
            </label>
            <label className="field">
              <span className="field-label">{t("trade.notes")}</span>
              <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
          </div>
          <div className="detail-grid" style={{ alignContent: 'start' }}>
            <div>
              <span>{t("trade.subtotal")}</span>
              <strong>{formatMoney(totals.subtotal)}</strong>
            </div>
            <div>
              <span>{t("trade.discount")}</span>
              <strong>{formatMoney(totals.discount)}</strong>
            </div>
            <div>
              <span>{t("trade.tax")}</span>
              <strong>{formatMoney(totals.tax)}</strong>
            </div>
            <div>
              <span>{t("trade.additionalCharges")}</span>
              <strong>{formatMoney(totals.extra)}</strong>
            </div>
            <div>
              <span>{t("trade.finalTotal")}</span>
              <strong>{formatMoney(totals.total)}</strong>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function TradeDetailPage({ docType }) {
  const { t } = useTranslation();
  const meta = docMeta(docType, t);
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { has } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState(null);

  function load() {
    setLoading(true);
    setError(null);
    api(`/${meta.plural}/${id}`)
      .then((result) => setData(result))
      .catch((err) => setError(err))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, docType]);

  useEffect(() => {
    if (searchParams.get('edit') === '1' && data && !editing) {
      setEditing(true);
    }
  }, [searchParams, data, editing]);

  async function handleDownload() {
    if (busy) return;
    setBusy('download');
    try {
      await download(`/${meta.plural}/${id}/slip/download`, data?.slip?.filename || `${meta.singular}-slip.pdf`);
      notify(t('trade.slipDownloaded'));
      load();
    } catch (err) {
      notify(t('trade.couldNotDownloadSlip', { error: err.message }), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function handleShare() {
    if (busy) return;
    setBusy('share');
    let method = 'web-share';
    try {
      const res = await fetch(`/api/${meta.plural}/${id}/slip/download?method=share&lang=${currentLanguage()}`, {
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'gtex' },
      });
      if (!res.ok) throw new Error(t('trade.sharePreparingFailed', { status: res.status }));
      const blob = await res.blob();
      const filename = data?.slip?.filename || `${meta.singular}-slip-${data?.transaction?.number || id}.pdf`;
      const file = new File([blob], filename, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: t('trade.slipShareTitle', { type: meta.singularTitle, no: data?.slip?.slip_no || '' }),
          text: `${meta.singularTitle} ${data?.transaction?.number || ''}`.trim(),
        });
        await api(`/${meta.plural}/${id}/slip/share`, {
          method: 'POST',
          body: { method: 'web-share', success: true },
        });
        notify(t('trade.slipShared'));
      } else {
        method = 'download-fallback';
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        await api(`/${meta.plural}/${id}/slip/share`, {
          method: 'POST',
          body: {
            method,
            success: false,
            error: 'Operating-system share sheet is not available; the slip was downloaded instead.',
          },
        });
        notify(t('trade.shareNotAvailable'), 'error');
      }
      load();
    } catch (err) {
      if (err?.name === 'AbortError') {
        notify(t('trade.sharingCancelled'), 'error');
        try {
          await api(`/${meta.plural}/${id}/slip/share`, {
            method: 'POST',
            body: { method, success: false, error: 'User cancelled the share sheet.' },
          });
        } catch {
          /* ignore */
        }
      } else {
        try {
          await api(`/${meta.plural}/${id}/slip/share`, {
            method: 'POST',
            body: { method, success: false, error: err.message || 'Share failed.' },
          });
        } catch {
          /* ignore */
        }
        notify(t('trade.couldNotShareSlip', { error: err.message }), 'error');
      }
    } finally {
      setBusy(null);
    }
  }

  async function cancelTransaction(event) {
    event.preventDefault();
    if (reason.trim().length < 3) {
      setActionError(t('trade.reasonAtLeast3'));
      return;
    }
    setBusy('cancel');
    setActionError(null);
    try {
      await api(`/${meta.plural}/${id}/cancel`, { method: 'POST', body: { reason: reason.trim() } });
      setCancelOpen(false);
      setReason('');
      notify(t('trade.cancelledToast', { type: meta.singularTitle }));
      load();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(null);
    }
  }

  async function regenerateSlip(event) {
    event.preventDefault();
    setBusy('regenerate');
    setActionError(null);
    try {
      await api(`/${meta.plural}/${id}/slip/regenerate${queryString({ lang: currentLanguage() })}`, {
        method: 'POST',
        body: { reason: reason.trim() || 'Slip regenerated' },
      });
      setRegenerateOpen(false);
      setReason('');
      notify(t('trade.slipRegenerated'));
      load();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(null);
    }
  }

  if (loading && !data) return <Spinner label={t('trade.loadingNoun', { noun: meta.singular })} />;
  if (error && !data) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} />
        <div>
          <strong>{t("trade.couldNotLoadThe")}{' '}{meta.singular}</strong>
          <p>{error.message}</p>
        </div>
        <Link to={`/${meta.plural}`} className="btn btn-secondary">{t("trade.backToList")}{' '}</Link>
      </div>
    );
  }

  const { transaction, party, lines, slip, balances, ledger_entries: ledgerEntries, permissions } = data;
  const canGenerate = has('slips.generate');
  const canPreview = has('slips.read');
  const canExport = has('slips.export');
  const canEdit = permissions?.edit ?? permissions?.write ?? has(meta.writePerm);

  function closeEdit() {
    setEditing(false);
    if (searchParams.get('edit')) {
      setSearchParams({}, { replace: true });
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow={t('trade.eyebrowSlip', { type: meta.singularTitle })}
        title={`${meta.singularTitle} ${transaction.number}`}
        subtitle={t('trade.documentDate', { date: formatDate(transaction.document_date), party: party?.display_name || '' })}
        backTo={`/${meta.plural}`}
        backLabel={meta.backLabel}
        actions={
          <div className="header-buttons">
            {canEdit ? (
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
                <Edit3 size={16} />{' '}{t('trade.editNounTitle', { noun: meta.singular })}{' '}
              </button>
            ) : null}
            {permissions?.can_cancel ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setReason('');
                  setActionError(null);
                  setCancelOpen(true);
                }}
              >
                <XCircle size={16} />{' '}{t('trade.cancelNoun', { noun: meta.singular })}{' '}
              </button>
            ) : null}
          </div>
        }
      />

      <div className="detail-grid">
        <div>
          <span>{t("trade.serialNumber")}</span>
          <strong className="mono">{transaction.number}</strong>
        </div>
        <div>
          <span>{t("trade.status")}</span>
          <strong>
            <Badge tone={transaction.status === 'cancelled' ? 'red' : 'green'}>{statusLabel(t, transaction.status)}</Badge>
          </strong>
        </div>
        <div>
          <span>{meta.partyLabel}</span>
          <strong>{party?.display_name || '-'}</strong>
        </div>
        <div>
          <span>{t("trade.finalTotal")}</span>
          <strong>{formatMoney(transaction.total)}</strong>
        </div>
        <div>
          <span>{t("trade.slipNumber")}</span>
          <strong className="mono">{slip?.slip_no || t('trade.notGenerated')}</strong>
        </div>
        <div>
          <span>{t("trade.created")}</span>
          <strong>{transaction.created_by_name || '-'}</strong>
          <span>{formatDateTime(transaction.created_at)}</span>
        </div>
      </div>

      <section className="panel balance-panel">
        <div className="panel-head">
          <div>
            <h2>{meta.partyLabel}{' '}{t("trade.balance")}</h2>
            <p>{t("trade.previousBalanceBeforeThisBillTheCurrent")}{' '}</p>
          </div>
        </div>
        <div className="balance-cards">
          <div className="balance-card">
            <span>{t("trade.previousBalance")}</span>
            <strong>{formatMoney(balances?.previous_balance ?? 0)}</strong>
          </div>
          <div className="balance-card">
            <span>{t("trade.currentBill")}</span>
            <strong>{formatMoney(balances?.current_bill ?? transaction.total)}</strong>
          </div>
          <div className="balance-card balance-card-final">
            <span>{t("trade.finalBalance")}</span>
            <strong>{formatMoney(balances?.final_balance ?? transaction.total)}</strong>
          </div>
        </div>
      </section>

      {transaction.status === 'cancelled' ? (
        <div className="alert alert-warning">
          <AlertCircle size={17} />
          <div>
            <strong>{t("trade.cancelledOn")}{' '}{formatDateTime(transaction.cancelled_at)}</strong>
            <p>
              {transaction.cancel_reason}{' '}{t("trade.by")}{' '}{transaction.cancelled_by_name || t('common.system')})
            </p>
          </div>
        </div>
      ) : null}

      <div className="detail-columns" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>
                <FileText size={17} />{' '}{t("trade.slipPdf")}{' '}</h2>
              <p>{t("trade.generatedLocallyAndStoredWithTheTransaction")}</p>
            </div>
          </div>
          {slip ? (
            <div className="detail-grid three">
              <div>
                <span>{t("trade.slipNo")}</span>
                <strong className="mono">{slip.slip_no}</strong>
              </div>
              <div>
                <span>{t("trade.status")}</span>
                <strong>
                  <Badge tone={slip.status === 'cancelled' ? 'red' : 'green'}>{statusLabel(t, slip.status)}</Badge>
                </strong>
              </div>
              <div>
                <span>{t("trade.version")}</span>
                <strong>{t("trade.v")}{slip.version}</strong>
              </div>
              <div>
                <span>{t("trade.generatedBy")}</span>
                <strong>{slip.generated_by_name || '-'}</strong>
                <span>{formatDateTime(slip.generated_at)}</span>
              </div>
              <div>
                <span>{t("trade.lastExportedBy")}</span>
                <strong>{slip.last_exported_by_name || '-'}</strong>
                <span>{slip.last_exported_at ? formatDateTime(slip.last_exported_at) : t('trade.notExportedYet')}</span>
              </div>
              <div>
                <span>{t("trade.file")}</span>
                <strong className="small">{slip.filename}</strong>
              </div>
            </div>
          ) : (
            <div className="alert alert-warning">
              <AlertCircle size={17} />
              <div>
                <strong>{t("trade.noSlipPdfIsSavedYet")}</strong>
                <p>{t("trade.generateTheSlipToPersistAPdf")}</p>
              </div>
            </div>
          )}
          {actionError && !cancelOpen && !regenerateOpen ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {actionError}
            </div>
          ) : null}
          <div className="header-buttons" style={{ flexWrap: 'wrap' }}>
            {canPreview ? (
              <a
                href={`/api/${meta.plural}/${id}/slip/preview?lang=${currentLanguage()}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary"
              >
                <Eye size={15} />{' '}{t("trade.preview")}{' '}</a>
            ) : null}
            {canExport && slip ? (
              <button type="button" className="btn btn-secondary" onClick={handleDownload} disabled={busy === 'download'}>
                {busy === 'download' ? <Loader2 size={15} className="spin" /> : <Download size={15} />}{' '}{t("trade.downloadPdf")}{' '}</button>
            ) : null}
            {canExport && slip ? (
              <button type="button" className="btn btn-secondary" onClick={handleShare} disabled={busy === 'share'}>
                {busy === 'share' ? <Loader2 size={15} className="spin" /> : <Share2 size={15} />}{' '}{t("trade.share")}{' '}</button>
            ) : null}
            {canGenerate ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setReason('');
                  setActionError(null);
                  setRegenerateOpen(true);
                }}
              >
                <RefreshCw size={15} /> {slip ? t('trade.regenerateSlip') : t('trade.generateSlip')}
              </button>
            ) : null}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>{t("trade.lineItems")}</h2>
              <p>{lines.length}{' '}{t("trade.lineS")}</p>
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>{t("trade.item")}</th>
                  <th className="num">{t("trade.qty")}</th>
                  <th>{t("trade.unit")}</th>
                  <th className="num">{meta.rateLabel}</th>
                  <th className="num">{t("trade.discount")}</th>
                  <th className="num">{t("trade.lineTotal")}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.id}>
                    <td>
                      <strong>{line.description}</strong>
                      {line.item_code ? <div className="muted small">{line.item_code}</div> : null}
                    </td>
                    <td className="num">{formatQty(line.qty)}</td>
                    <td>{line.unit || '-'}</td>
                    <td className="num">
                      {formatMoney(line.unit_price ?? line.unit_cost ?? 0)}
                    </td>
                    <td className="num">{formatMoney(line.discount)}</td>
                    <td className="num strong">{formatMoney(line.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="detail-grid three" style={{ marginTop: 12 }}>
            <div>
              <span>{t("trade.subtotal")}</span>
              <strong>{formatMoney(transaction.subtotal)}</strong>
            </div>
            <div>
              <span>{t("trade.discount")}</span>
              <strong>{formatMoney(transaction.discount_total)}</strong>
            </div>
            <div>
              <span>{t("trade.tax")}</span>
              <strong>{formatMoney(transaction.tax_total)}</strong>
            </div>
            <div>
              <span>{t("trade.additionalCharges")}</span>
              <strong>{formatMoney(transaction.additional_charges)}</strong>
            </div>
            <div>
              <span>{t("trade.finalTotal")}</span>
              <strong>{formatMoney(transaction.total)}</strong>
            </div>
          </div>
          {transaction.notes ? (
            <p className="muted" style={{ marginTop: 10 }}>
              <strong>{t("trade.notes2")}</strong> {transaction.notes}
            </p>
          ) : null}
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>{t("trade.ledgerEntries")}</h2>
            <p>{t("trade.postedEntriesLinkedToThisTransactionCancellation")}</p>
          </div>
        </div>
        {!ledgerEntries?.length ? (
          <p className="panel-empty">{t("trade.noLedgerEntriesReferenceThisTransaction")}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("trade.date")}</th>
                  <th>{t("trade.account")}</th>
                  <th className="num">{t("trade.debit")}</th>
                  <th className="num">{t("trade.credit")}</th>
                  <th>{t("trade.source")}</th>
                  <th>{t("trade.postedAt")}</th>
                </tr>
              </thead>
              <tbody>
                {ledgerEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatDate(entry.transaction_date)}</td>
                    <td>
                      <Link to={`/accounts/${entry.account_id}`} className="table-link">
                        {entry.account_code_snapshot || entry.current_account_code || ''}{' '}
                        {entry.account_name_snapshot || entry.current_account_name || ''}
                      </Link>
                    </td>
                    <td className="num">{entry.direction === 'debit' ? formatMoney(entry.amount) : '-'}</td>
                    <td className="num">{entry.direction === 'credit' ? formatMoney(entry.amount) : '-'}</td>
                    <td>{sourceLabel(t, entry.source)}</td>
                    <td>{formatDateTime(entry.posted_at || entry.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing ? (
        <TradeCreateModal
          docType={docType}
          meta={meta}
          initial={data}
          onClose={closeEdit}
          onSaved={(saved) => {
            setEditing(false);
            if (searchParams.get('edit')) setSearchParams({}, { replace: true });
            if (saved.slip_error) {
              notify(t('trade.updatedSlipFailed', { error: saved.slip_error }), 'error');
            } else {
              notify(t('trade.updatedWithSlip', { type: meta.singularTitle }));
            }
            load();
          }}
        />
      ) : null}

      {cancelOpen ? (
        <Modal
          title={t('trade.cancelTradeTitle', { noun: meta.singular, number: transaction.number })}
          subtitle={t("trade.cancellationPostsReversingStockAndLedgerEntries")}
          onClose={() => setCancelOpen(false)}
          danger
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setCancelOpen(false)}>{t("trade.keepTransaction")}{' '}</button>
              <button type="submit" form="cancel-trade-form" className="btn btn-danger" disabled={busy === 'cancel'}>
                {busy === 'cancel' ? <Loader2 size={15} className="spin" /> : <XCircle size={15} />}{' '}{t('trade.cancelNoun', { noun: meta.singular })}
              </button>
            </>
          }
        >
          {actionError ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {actionError}
            </div>
          ) : null}
          <form id="cancel-trade-form" onSubmit={cancelTransaction}>
            <label className="field">
              <span className="field-label">{t("trade.reason")}{' '}<em>*</em>
              </span>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("trade.explainWhyThisDocumentIsBeingCancelled")}
                autoFocus
              />
            </label>
          </form>
        </Modal>
      ) : null}

      {regenerateOpen ? (
        <Modal
          title={slip ? t('trade.regenerateSlipPdfTitle') : t('trade.generateSlipPdfTitle')}
          subtitle={slip ? t('trade.regenerateSlipSubtitle') : t('trade.generateSlipSubtitle')}
          onClose={() => setRegenerateOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setRegenerateOpen(false)}>{t("trade.cancel")}{' '}</button>
              <button type="submit" form="regenerate-slip-form" className="btn btn-primary" disabled={busy === 'regenerate'}>
                {busy === 'regenerate' ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
                {slip ? t('trade.regenerateSlip') : t('trade.generateSlip')}
              </button>
            </>
          }
        >
          {actionError ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {actionError}
            </div>
          ) : null}
          <form id="regenerate-slip-form" onSubmit={regenerateSlip}>
            <label className="field">
              <span className="field-label">{t("trade.revisionNote")}</span>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("trade.optionalReasonForThisRevision")}
                autoFocus
              />
            </label>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

export function SalesPage() {
  return <TradeListPage docType="sale" />;
}

export function PurchasePage() {
  return <TradeListPage docType="purchase" />;
}

export function SaleDetailPage() {
  return <TradeDetailPage docType="sale" />;
}

export function PurchaseDetailPage() {
  return <TradeDetailPage docType="purchase" />;
}

export default TradeListPage;
