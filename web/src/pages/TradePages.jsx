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

function docMeta(docType) {
  if (docType === 'purchase') {
    return {
      plural: 'purchases',
      singular: 'purchase',
      title: 'Purchase Slips',
      singularTitle: 'Purchase',
      eyebrow: 'Purchase workflow',
      subtitle:
        'Record supplier purchases, generate purchase slip PDFs and re-export them without duplicating the underlying transaction.',
      partyEndpoint: '/suppliers',
      partyLabel: 'Supplier',
      rateLabel: 'Unit cost',
      priceKey: 'purchase_price',
      writePerm: 'purchases.write',
      readPerm: 'purchases.read',
    };
  }
  return {
    plural: 'sales',
    singular: 'sale',
    title: 'Sales Slips',
    singularTitle: 'Sale',
    eyebrow: 'Sales workflow',
    subtitle:
      'Record customer sales, generate sales slip PDFs and re-export them without duplicating the underlying transaction.',
    partyEndpoint: '/customers',
    partyLabel: 'Customer',
    rateLabel: 'Unit price',
    priceKey: 'sale_price',
    writePerm: 'sales.write',
    readPerm: 'sales.read',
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
  const meta = docMeta(docType);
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
                <Plus size={16} /> New {meta.singular}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
            </button>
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
              placeholder={`Search by ${meta.singular} number or ${meta.partyLabel.toLowerCase()}...`}
            />
          </div>
          <div className="toolbar-actions">
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label="Status"
            >
              <option value="">All statuses</option>
              <option value="finalized">Finalized</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              aria-label="From date"
            />
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              aria-label="To date"
            />
          </div>
        </div>

        {loading && !data ? (
          <Spinner label={`Loading ${meta.title.toLowerCase()}...`} />
        ) : !data?.rows?.length ? (
          <EmptyState
            title={`No ${meta.title.toLowerCase()} yet`}
            message={canWrite
                ? `Create the first ${meta.singular} to generate a saved PDF slip.`
                : 'No documents match the selected filters.'
            }
            action={
              canWrite ? (
                <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
                  <Plus size={16} /> New {meta.singular}
                </button>
              ) : null
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Date</th>
                  <th>{meta.partyLabel}</th>
                  <th className="num">Total</th>
                  <th>Status</th>
                  <th>Slip</th>
                  <th className="num">Actions</th>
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
                      <Badge tone={row.status === 'cancelled' ? 'red' : 'green'}>{row.status}</Badge>
                    </td>
                    <td>
                      {row.slip_no ? (
                        <div>
                          <strong className="mono small">{row.slip_no}</strong>
                          <div>
                            <Badge tone={row.slip_status === 'cancelled' ? 'red' : 'blue'}>{row.slip_status}</Badge>
                          </div>
                        </div>
                      ) : (
                        <span className="muted small">Not generated</span>
                      )}
                    </td>
                    <td className="num">
                      <div className="row-actions">
                        <Link to={`/${meta.plural}/${row.id}`} className="btn btn-secondary btn-sm">
                          <Eye size={14} /> Detail
                        </Link>
                        {(row.can_edit ?? canWrite) ? (
                          <Link
                            to={`/${meta.plural}/${row.id}?edit=1`}
                            className="btn btn-secondary btn-sm"
                          >
                            <Edit3 size={14} /> Edit
                          </Link>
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
              notify(`Transaction saved, but slip PDF failed: ${created.slip_error}`, 'error');
            } else {
              notify(`${meta.singularTitle} saved and slip PDF generated.`);
            }
            navigate(`/${meta.plural}/${created.transaction.id}`);
          }}
        />
      ) : null}
    </div>
  );
}

function TradeCreateModal({ docType, meta, onClose, onCreated, onSaved = null, initial = null }) {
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
      const res = await fetch(`/api/${meta.plural}/preview`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'gtex',
        },
        body: JSON.stringify(payload()),
      });
      if (!res.ok) {
        let message = `Preview failed (${res.status})`;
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
      notify('Draft slip preview opened.');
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
        editMode ? `/${meta.plural}/${initial.transaction.id}` : `/${meta.plural}`,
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
      <Modal title={editMode ? `Edit ${meta.singular}` : `New ${meta.singular}`} onClose={onClose} size="lg">
        <Spinner label="Loading form data..." />
      </Modal>
    );
  }

  return (
    <Modal
      title={editMode ? `Edit ${meta.singular} ${initial.transaction.number}` : `New ${meta.singular}`}
      subtitle={
        editMode
          ? 'Saving updates reverses and reposts the linked stock and ledger entries, then regenerates the slip PDF.'
          : 'Finalized transactions are posted to the General Ledger and a slip PDF is saved automatically.'
      }
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-secondary" onClick={previewDraft}>
            <Eye size={15} /> Preview slip
          </button>
          <button type="submit" form="trade-create-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Loader2 size={15} className="spin" /> : editMode ? <Edit3 size={15} /> : <FileText size={15} />}
            {saving ? 'Saving...' : editMode ? 'Save changes' : `Save ${meta.singular}`}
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
              <option value="">Select {meta.partyLabel.toLowerCase()}...</option>
              {parties.map((party) => (
                <option key={party.id} value={party.id}>
                  {party.display_name || party.account_title || `${party.first_name || ''} ${party.last_name || ''}`.trim()}
                </option>
              ))}
            </select>
            {fieldErrors.party_id ? <span className="field-error">{fieldErrors.party_id}</span> : null}
          </label>
          <label className={`field ${fieldErrors.document_date ? 'has-error' : ''}`}>
            <span className="field-label">
              Date <em>*</em>
            </span>
            <input type="date" value={documentDate} onChange={(e) => setDocumentDate(e.target.value)} required />
            {fieldErrors.document_date ? <span className="field-error">{fieldErrors.document_date}</span> : null}
          </label>
        </div>

        <div className="panel" style={{ marginTop: 14 }}>
          <div className="panel-head">
            <div>
              <h2>Line items</h2>
              <p>Item, quantity, unit, {meta.rateLabel.toLowerCase()} and discount.</p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLines((c) => [...c, blankLine()])}>
              <Plus size={14} /> Add line
            </button>
          </div>
          {fieldErrors.lines ? <div className="alert alert-error">{fieldErrors.lines}</div> : null}
          <div className="table-scroll">
            <table className="data-table compact trade-lines-table">
              <thead>
                <tr>
                  <th style={{ minWidth: 190 }}>Item</th>
                  <th style={{ minWidth: 170 }}>Description</th>
                  <th style={{ minWidth: 112 }}>Qty</th>
                  <th style={{ minWidth: 88 }}>Unit</th>
                  <th style={{ minWidth: 118 }}>{meta.rateLabel}</th>
                  <th style={{ minWidth: 108 }}>Discount</th>
                  <th className="num">Line total</th>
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
                        aria-label="Item"
                      >
                        <option value="">Select item...</option>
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
                        placeholder="Description"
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
                        aria-label="Quantity"
                      />
                    </td>
                    <td>
                      <input
                        value={line.unit}
                        onChange={(e) => updateLine(index, { unit: e.target.value })}
                        aria-label="Unit"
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
                        aria-label="Discount"
                      />
                    </td>
                    <td className="num strong">{formatMoney(totals.lineTotals[index] || 0)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm btn-icon-danger"
                        onClick={() => setLines((c) => (c.length > 1 ? c.filter((_, i) => i !== index) : c))}
                        title="Remove line"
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
              <span className="field-label">Tax total</span>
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
              <span className="field-label">Additional charges</span>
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
              <span className="field-label">Notes</span>
              <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
          </div>
          <div className="detail-grid" style={{ alignContent: 'start' }}>
            <div>
              <span>Subtotal</span>
              <strong>{formatMoney(totals.subtotal)}</strong>
            </div>
            <div>
              <span>Discount</span>
              <strong>{formatMoney(totals.discount)}</strong>
            </div>
            <div>
              <span>Tax</span>
              <strong>{formatMoney(totals.tax)}</strong>
            </div>
            <div>
              <span>Additional charges</span>
              <strong>{formatMoney(totals.extra)}</strong>
            </div>
            <div>
              <span>Final total</span>
              <strong>{formatMoney(totals.total)}</strong>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function TradeDetailPage({ docType }) {
  const meta = docMeta(docType);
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
      notify('Slip PDF downloaded.');
      load();
    } catch (err) {
      notify(`Could not download slip: ${err.message}`, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function handleShare() {
    if (busy) return;
    setBusy('share');
    let method = 'web-share';
    try {
      const res = await fetch(`/api/${meta.plural}/${id}/slip/download?method=share`, {
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'gtex' },
      });
      if (!res.ok) throw new Error(`Slip could not be prepared for sharing (${res.status}).`);
      const blob = await res.blob();
      const filename = data?.slip?.filename || `${meta.singular}-slip-${data?.transaction?.number || id}.pdf`;
      const file = new File([blob], filename, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${meta.singularTitle} slip ${data?.slip?.slip_no || ''}`.trim(),
          text: `${meta.singularTitle} ${data?.transaction?.number || ''}`.trim(),
        });
        await api(`/${meta.plural}/${id}/slip/share`, {
          method: 'POST',
          body: { method: 'web-share', success: true },
        });
        notify('Slip handed off to the system share sheet.');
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
        notify('Share sheet is not available here. The slip was downloaded instead.', 'error');
      }
      load();
    } catch (err) {
      if (err?.name === 'AbortError') {
        notify('Sharing was cancelled.', 'error');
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
        notify(`Could not share slip: ${err.message}`, 'error');
      }
    } finally {
      setBusy(null);
    }
  }

  async function cancelTransaction(event) {
    event.preventDefault();
    if (reason.trim().length < 3) {
      setActionError('Enter a reason of at least 3 characters.');
      return;
    }
    setBusy('cancel');
    setActionError(null);
    try {
      await api(`/${meta.plural}/${id}/cancel`, { method: 'POST', body: { reason: reason.trim() } });
      setCancelOpen(false);
      setReason('');
      notify(`${meta.singularTitle} cancelled and ledger entries reversed.`);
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
      await api(`/${meta.plural}/${id}/slip/regenerate`, {
        method: 'POST',
        body: { reason: reason.trim() || 'Slip regenerated' },
      });
      setRegenerateOpen(false);
      setReason('');
      notify('Slip PDF regenerated. The previous version was retained as a revision.');
      load();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(null);
    }
  }

  if (loading && !data) return <Spinner label={`Loading ${meta.singular}...`} />;
  if (error && !data) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} />
        <div>
          <strong>Could not load the {meta.singular}</strong>
          <p>{error.message}</p>
        </div>
        <Link to={`/${meta.plural}`} className="btn btn-secondary">
          Back to list
        </Link>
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
        eyebrow={`${meta.singularTitle} slip`}
        title={`${meta.singularTitle} ${transaction.number}`}
        subtitle={`Document date ${formatDate(transaction.document_date)} - ${party?.display_name || ''}`}
        backTo={`/${meta.plural}`}
        backLabel={`Back to ${meta.plural}`}
        actions={
          <div className="header-buttons">
            {canEdit ? (
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
                <Edit3 size={16} /> Edit {meta.singular}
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
                <XCircle size={16} /> Cancel {meta.singular}
              </button>
            ) : null}
          </div>
        }
      />

      <div className="detail-grid">
        <div>
          <span>Serial number</span>
          <strong className="mono">{transaction.number}</strong>
        </div>
        <div>
          <span>Status</span>
          <strong>
            <Badge tone={transaction.status === 'cancelled' ? 'red' : 'green'}>{transaction.status}</Badge>
          </strong>
        </div>
        <div>
          <span>{meta.partyLabel}</span>
          <strong>{party?.display_name || '-'}</strong>
        </div>
        <div>
          <span>Final total</span>
          <strong>{formatMoney(transaction.total)}</strong>
        </div>
        <div>
          <span>Slip number</span>
          <strong className="mono">{slip?.slip_no || 'Not generated'}</strong>
        </div>
        <div>
          <span>Created</span>
          <strong>{transaction.created_by_name || '-'}</strong>
          <span>{formatDateTime(transaction.created_at)}</span>
        </div>
      </div>

      <section className="panel balance-panel">
        <div className="panel-head">
          <div>
            <h2>{meta.partyLabel} balance</h2>
            <p>
              Previous balance before this bill, the current bill amount, and the resulting final balance.
            </p>
          </div>
        </div>
        <div className="balance-cards">
          <div className="balance-card">
            <span>Previous balance</span>
            <strong>{formatMoney(balances?.previous_balance ?? 0)}</strong>
          </div>
          <div className="balance-card">
            <span>Current bill</span>
            <strong>{formatMoney(balances?.current_bill ?? transaction.total)}</strong>
          </div>
          <div className="balance-card balance-card-final">
            <span>Final balance</span>
            <strong>{formatMoney(balances?.final_balance ?? transaction.total)}</strong>
          </div>
        </div>
      </section>

      {transaction.status === 'cancelled' ? (
        <div className="alert alert-warning">
          <AlertCircle size={17} />
          <div>
            <strong>Cancelled on {formatDateTime(transaction.cancelled_at)}</strong>
            <p>
              {transaction.cancel_reason} (by {transaction.cancelled_by_name || 'system'})
            </p>
          </div>
        </div>
      ) : null}

      <div className="detail-columns" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>
                <FileText size={17} /> Slip PDF
              </h2>
              <p>Generated locally and stored with the transaction. Re-exporting never duplicates the transaction.</p>
            </div>
          </div>
          {slip ? (
            <div className="detail-grid three">
              <div>
                <span>Slip no</span>
                <strong className="mono">{slip.slip_no}</strong>
              </div>
              <div>
                <span>Status</span>
                <strong>
                  <Badge tone={slip.status === 'cancelled' ? 'red' : 'green'}>{slip.status}</Badge>
                </strong>
              </div>
              <div>
                <span>Version</span>
                <strong>v{slip.version}</strong>
              </div>
              <div>
                <span>Generated by</span>
                <strong>{slip.generated_by_name || '-'}</strong>
                <span>{formatDateTime(slip.generated_at)}</span>
              </div>
              <div>
                <span>Last exported by</span>
                <strong>{slip.last_exported_by_name || '-'}</strong>
                <span>{slip.last_exported_at ? formatDateTime(slip.last_exported_at) : 'Not exported yet'}</span>
              </div>
              <div>
                <span>File</span>
                <strong className="small">{slip.filename}</strong>
              </div>
            </div>
          ) : (
            <div className="alert alert-warning">
              <AlertCircle size={17} />
              <div>
                <strong>No slip PDF is saved yet</strong>
                <p>Generate the slip to persist a PDF for later retrieval and export.</p>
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
                href={`/api/${meta.plural}/${id}/slip/preview`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary"
              >
                <Eye size={15} /> Preview
              </a>
            ) : null}
            {canExport && slip ? (
              <button type="button" className="btn btn-secondary" onClick={handleDownload} disabled={busy === 'download'}>
                {busy === 'download' ? <Loader2 size={15} className="spin" /> : <Download size={15} />} Download PDF
              </button>
            ) : null}
            {canExport && slip ? (
              <button type="button" className="btn btn-secondary" onClick={handleShare} disabled={busy === 'share'}>
                {busy === 'share' ? <Loader2 size={15} className="spin" /> : <Share2 size={15} />} Share
              </button>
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
                <RefreshCw size={15} /> {slip ? 'Regenerate slip' : 'Generate slip'}
              </button>
            ) : null}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Line items</h2>
              <p>{lines.length} line(s)</p>
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">Qty</th>
                  <th>Unit</th>
                  <th className="num">{meta.rateLabel}</th>
                  <th className="num">Discount</th>
                  <th className="num">Line total</th>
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
              <span>Subtotal</span>
              <strong>{formatMoney(transaction.subtotal)}</strong>
            </div>
            <div>
              <span>Discount</span>
              <strong>{formatMoney(transaction.discount_total)}</strong>
            </div>
            <div>
              <span>Tax</span>
              <strong>{formatMoney(transaction.tax_total)}</strong>
            </div>
            <div>
              <span>Additional charges</span>
              <strong>{formatMoney(transaction.additional_charges)}</strong>
            </div>
            <div>
              <span>Final total</span>
              <strong>{formatMoney(transaction.total)}</strong>
            </div>
          </div>
          {transaction.notes ? (
            <p className="muted" style={{ marginTop: 10 }}>
              <strong>Notes:</strong> {transaction.notes}
            </p>
          ) : null}
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Ledger entries</h2>
            <p>Posted entries linked to this transaction. Cancellation adds reversing entries instead of editing history.</p>
          </div>
        </div>
        {!ledgerEntries?.length ? (
          <p className="panel-empty">No ledger entries reference this transaction.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Account</th>
                  <th className="num">Debit</th>
                  <th className="num">Credit</th>
                  <th>Source</th>
                  <th>Posted at</th>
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
                    <td>{entry.source}</td>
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
              notify(`Transaction updated, but slip PDF failed: ${saved.slip_error}`, 'error');
            } else {
              notify(`${meta.singularTitle} updated and slip PDF refreshed.`);
            }
            load();
          }}
        />
      ) : null}

      {cancelOpen ? (
        <Modal
          title={`Cancel ${meta.singular} ${transaction.number}`}
          subtitle="Cancellation posts reversing stock and ledger entries. The original transaction and slip PDF remain in history."
          onClose={() => setCancelOpen(false)}
          danger
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setCancelOpen(false)}>
                Keep transaction
              </button>
              <button type="submit" form="cancel-trade-form" className="btn btn-danger" disabled={busy === 'cancel'}>
                {busy === 'cancel' ? <Loader2 size={15} className="spin" /> : <XCircle size={15} />} Cancel {meta.singular}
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
              <span className="field-label">
                Reason <em>*</em>
              </span>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why this document is being cancelled"
                autoFocus
              />
            </label>
          </form>
        </Modal>
      ) : null}

      {regenerateOpen ? (
        <Modal
          title={slip ? 'Regenerate slip PDF' : 'Generate slip PDF'}
          subtitle={
            slip
              ? 'The previous PDF version is retained as an immutable revision; the underlying transaction is not duplicated.'
              : 'A PDF slip will be generated locally and saved with this transaction.'
          }
          onClose={() => setRegenerateOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setRegenerateOpen(false)}>
                Cancel
              </button>
              <button type="submit" form="regenerate-slip-form" className="btn btn-primary" disabled={busy === 'regenerate'}>
                {busy === 'regenerate' ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
                {slip ? 'Regenerate slip' : 'Generate slip'}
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
              <span className="field-label">Revision note</span>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional reason for this revision"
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
