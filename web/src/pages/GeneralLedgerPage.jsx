import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { api, download, queryString } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';
import Pagination from '../components/Pagination.jsx';
import { Spinner } from '../components/Loading.jsx';
import { formatDate, formatDateTime, formatMoney, firstOfMonthInput, todayInput } from '../utils.js';

const SORTABLE = [
  { key: 'date', label: 'Date' },
  { key: 'account_code', label: 'Code' },
  { key: 'account_name', label: 'Account name' },
  { key: 'narration', label: 'Narration' },
  { key: 'reference', label: 'Reference' },
  { key: 'voucher_no', label: 'Voucher serial' },
  { key: 'debit', label: 'Debit', num: true },
  { key: 'credit', label: 'Credit', num: true },
];

function SortHeader({ column, sort, dir, onSort }) {
  const active = sort === column.key;
  return (
    <th className={`${column.num ? 'num' : ''} sortable ${active ? 'sorted' : ''}`}>
      <button type="button" onClick={() => onSort(column.key)}>
        {column.label}
        {active ? <span className="sort-indicator">{dir === 'asc' ? ' ^' : ' v'}</span> : null}
      </button>
    </th>
  );
}

function VoucherModal({ accounts, initial, onClose, onSaved }) {
  const { notify } = useToast();
  const editMode = Boolean(initial?.id);
  const [form, setForm] = useState({
    account_id: initial?.account_id ? String(initial.account_id) : '',
    voucher_no: initial?.voucher_no || '',
    transaction_date: initial?.transaction_date
      ? String(initial.transaction_date).slice(0, 10)
      : todayInput(),
    direction: initial?.direction || (initial?.debit ? 'debit' : 'credit'),
    amount: initial ? String(initial.debit || initial.credit || '') : '',
    reference: initial?.reference || '',
    note: initial?.narration || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  function update(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setFieldErrors({});
    try {
      const payload = {
        account_id: form.account_id ? Number(form.account_id) : null,
        voucher_no: form.voucher_no.trim() || null,
        transaction_date: form.transaction_date,
        direction: form.direction,
        amount: Number(String(form.amount).replace(/,/g, '')),
        reference: form.reference.trim() || null,
        note: form.note.trim() || null,
      };
      await api(editMode ? `/vouchers/${initial.id}` : '/vouchers', {
        method: editMode ? 'PUT' : 'POST',
        body: payload,
      });
      notify(editMode ? 'General voucher updated.' : 'General voucher created.');
      onSaved();
    } catch (err) {
      setError(err);
      setFieldErrors(err.fields || {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={editMode ? `Edit voucher ${initial.voucher_no}` : 'New general voucher'}
      subtitle="Each general voucher has a unique serial number that can be searched, edited and traced in the General Ledger."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="voucher-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Loader2 size={15} className="spin" /> : editMode ? <Edit3 size={15} /> : <Plus size={15} />}
            {saving ? 'Saving...' : editMode ? 'Save voucher' : 'Create voucher'}
          </button>
        </>
      }
    >
      {error ? (
        <div className="alert alert-error">
          <AlertCircle size={17} /> {error.message}
        </div>
      ) : null}
      <form id="voucher-form" onSubmit={submit}>
        <div className="form-grid two">
          <label className={`field ${fieldErrors.voucher_no ? 'has-error' : ''}`}>
            <span className="field-label">Voucher serial number</span>
            <input
              value={form.voucher_no}
              onChange={(e) => update('voucher_no', e.target.value)}
              placeholder={editMode ? 'Enter voucher serial number' : 'Leave blank to generate automatically'}
            />
            {fieldErrors.voucher_no ? <span className="field-error">{fieldErrors.voucher_no}</span> : null}
          </label>
          <label className={`field ${fieldErrors.transaction_date ? 'has-error' : ''}`}>
            <span className="field-label">
              Date <em>*</em>
            </span>
            <input
              type="date"
              value={form.transaction_date}
              onChange={(e) => update('transaction_date', e.target.value)}
              required
            />
            {fieldErrors.transaction_date ? (
              <span className="field-error">{fieldErrors.transaction_date}</span>
            ) : null}
          </label>
          <label className={`field ${fieldErrors.account_id ? 'has-error' : ''}`}>
            <span className="field-label">
              Account <em>*</em>
            </span>
            <select
              value={form.account_id}
              onChange={(e) => update('account_id', e.target.value)}
              required
            >
              <option value="">Select account...</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code ? `${account.code} - ` : ''}
                  {account.title}
                  {!account.active ? ' (archived)' : ''}
                </option>
              ))}
            </select>
            {fieldErrors.account_id ? <span className="field-error">{fieldErrors.account_id}</span> : null}
          </label>
          <label className={`field ${fieldErrors.direction ? 'has-error' : ''}`}>
            <span className="field-label">
              Direction <em>*</em>
            </span>
            <select
              value={form.direction}
              onChange={(e) => update('direction', e.target.value)}
              required
            >
              <option value="debit">Debit</option>
              <option value="credit">Credit</option>
            </select>
            {fieldErrors.direction ? <span className="field-error">{fieldErrors.direction}</span> : null}
          </label>
          <label className={`field ${fieldErrors.amount ? 'has-error' : ''}`}>
            <span className="field-label">
              Amount <em>*</em>
            </span>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={form.amount}
              onChange={(e) => update('amount', e.target.value)}
              required
            />
            {fieldErrors.amount ? <span className="field-error">{fieldErrors.amount}</span> : null}
          </label>
          <label className="field">
            <span className="field-label">Reference</span>
            <input
              value={form.reference}
              onChange={(e) => update('reference', e.target.value)}
              placeholder="Optional reference"
            />
          </label>
          <label className="field field-full">
            <span className="field-label">Narration</span>
            <textarea
              rows={3}
              value={form.note}
              onChange={(e) => update('note', e.target.value)}
              placeholder="Describe this general voucher"
            />
          </label>
        </div>
      </form>
    </Modal>
  );
}

export default function GeneralLedgerPage() {
  const { has } = useAuth();
  const { settings } = useMeta();
  const { notify } = useToast();
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState('');
  const [accountFrom, setAccountFrom] = useState('');
  const [accountTo, setAccountTo] = useState('');
  const [from, setFrom] = useState(firstOfMonthInput());
  const [to, setTo] = useState(todayInput());
  const [status, setStatus] = useState('');
  const [sourceType, setSourceType] = useState('');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState('date');
  const [dir, setDir] = useState('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [reversing, setReversing] = useState(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseDate, setReverseDate] = useState(todayInput());
  const [reverseError, setReverseError] = useState(null);
  const [reverseBusy, setReverseBusy] = useState(false);
  const [voucherModal, setVoucherModal] = useState(null);

  const canWrite = has('accounts.write');
  const canReverse = canWrite;
  const canExport = has('ledger.export');

  useEffect(() => {
    const onCreate = () => {
      if (canWrite) setVoucherModal({});
    };
    window.addEventListener('lb:quick-create', onCreate);
    return () => window.removeEventListener('lb:quick-create', onCreate);
  }, [canWrite]);

  useEffect(() => {
    let active = true;
    api('/ledger/accounts')
      .then((result) => active && setAccounts(result.rows || []))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const params = useMemo(() => {
    const out = {
      account_id: accountId || undefined,
      account_from: !accountId ? accountFrom || undefined : undefined,
      account_to: !accountId ? accountTo || undefined : undefined,
      from: from || undefined,
      to: to || undefined,
      status: status || undefined,
      source_type: sourceType || undefined,
      q: debouncedQuery || undefined,
      sort,
      dir,
      page,
      pageSize,
    };
    return out;
  }, [accountId, accountFrom, accountTo, from, to, status, sourceType, debouncedQuery, sort, dir, page, pageSize]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api(`/ledger${queryString(params)}`)
      .then((result) => {
        if (!active) return;
        setData(result);
        setPage(result.page);
      })
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [params, reloadKey]);

  function changeFilter(setter, value) {
    setter(value);
    setPage(1);
  }

  function toggleSort(key) {
    if (sort === key) setDir((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSort(key);
      setDir('asc');
    }
    setPage(1);
  }

  async function exportLedger(format) {
    try {
      const exportParams = { ...params, format };
      delete exportParams.page;
      delete exportParams.pageSize;
      await download(`/ledger/export${queryString(exportParams)}`, `general-ledger.${format}`);
      notify(`General Ledger exported as ${format.toUpperCase()}.`);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function submitReverse(event) {
    event.preventDefault();
    if (reverseReason.trim().length < 3) {
      setReverseError('Enter a reason of at least 3 characters.');
      return;
    }
    setReverseBusy(true);
    setReverseError(null);
    try {
      await api(`/ledger/entries/${reversing.id}/reverse`, {
        method: 'POST',
        body: { reason: reverseReason.trim(), transaction_date: reverseDate },
      });
      notify('Reversal entry posted. The original entry remains in history.');
      setReversing(null);
      setReverseReason('');
      setReloadKey((k) => k + 1);
    } catch (err) {
      setReverseError(err.message);
    } finally {
      setReverseBusy(false);
    }
  }

  const currency = settings.currency || 'PKR';

  return (
    <div>
      <PageHeader
        eyebrow="Accounts"
        title="General Ledger"
        subtitle="Account-wise posted entries with date filters, opening/period/closing balances, source transaction links, sorting and export."
        actions={
          <div className="header-buttons">
            {canWrite ? (
              <button type="button" className="btn btn-primary" onClick={() => setVoucherModal({})}>
                <Plus size={15} /> New voucher
              </button>
            ) : null}
            {canExport ? (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => exportLedger('csv')}>
                  <FileSpreadsheet size={15} /> Export CSV
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => exportLedger('pdf')}>
                  <FileText size={15} /> Export PDF
                </button>
              </>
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

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              <Filter size={17} /> Filters
            </h2>
            <p>Select one account, a code range, or leave all blank to view every account.</p>
          </div>
        </div>
        <div className="form-grid two">
          <label className="field">
            <span className="field-label">Account</span>
            <select
              value={accountId}
              onChange={(e) => changeFilter(setAccountId, e.target.value)}
            >
              <option value="">All accounts / range below</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code ? `${account.code} - ` : ''}
                  {account.title}
                  {!account.active ? ' (archived)' : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="form-grid two">
            <label className="field">
              <span className="field-label">From account code</span>
              <select
                value={accountFrom}
                disabled={Boolean(accountId)}
                onChange={(e) => changeFilter(setAccountFrom, e.target.value)}
              >
                <option value="">Start</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.code || ''} disabled={!account.code}>
                    {account.code ? `${account.code} - ${account.title}` : account.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">To account code</span>
              <select
                value={accountTo}
                disabled={Boolean(accountId)}
                onChange={(e) => changeFilter(setAccountTo, e.target.value)}
              >
                <option value="">End</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.code || ''} disabled={!account.code}>
                    {account.code ? `${account.code} - ${account.title}` : account.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span className="field-label">From date</span>
            <input
              type="date"
              value={from}
              onChange={(e) => changeFilter(setFrom, e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">To date</span>
            <input type="date" value={to} onChange={(e) => changeFilter(setTo, e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Status</span>
            <select value={status} onChange={(e) => changeFilter(setStatus, e.target.value)}>
              <option value="">All statuses</option>
              <option value="posted">Posted</option>
              <option value="draft">Draft (unposted)</option>
              <option value="reversed">Reversed</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Source type</span>
            <select value={sourceType} onChange={(e) => changeFilter(setSourceType, e.target.value)}>
              <option value="">All sources</option>
              <option value="sale">Sale</option>
              <option value="purchase">Purchase</option>
              <option value="opening">Opening balance</option>
              <option value="opening_adjustment">Opening adjustment</option>
              <option value="manual">Manual movement</option>
              <option value="reversal">Reversal</option>
              <option value="sale_cancel">Sale cancellation</option>
              <option value="purchase_cancel">Purchase cancellation</option>
            </select>
          </label>
          <label className="field field-full">
            <span className="field-label">Search narration, reference, voucher serial or account</span>
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by voucher serial, narration, reference or account..."
            />
          </label>
        </div>
      </section>

      {data ? (
        <div className="detail-grid">
          <div>
            <span>Opening balance</span>
            <strong>{formatMoney(data.totals.opening_balance, currency)}</strong>
          </div>
          <div>
            <span>Period debit total</span>
            <strong className="strong">{formatMoney(data.totals.debit, currency)}</strong>
          </div>
          <div>
            <span>Period credit total</span>
            <strong>{formatMoney(data.totals.credit, currency)}</strong>
          </div>
          <div>
            <span>Closing balance</span>
            <strong>{formatMoney(data.totals.closing_balance, currency)}</strong>
          </div>
          <div>
            <span>Entries matched</span>
            <strong>{Number(data.total).toLocaleString()}</strong>
          </div>
        </div>
      ) : null}

      <div className="table-card">
        {loading && !data ? (
          <Spinner label="Loading General Ledger..." />
        ) : !data?.entries?.length ? (
          <div className="empty-state">
            <h3>No ledger entries found</h3>
            <p>No posted entries match the selected account, date and search filters.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  {SORTABLE.map((column) => (
                    <SortHeader key={column.key} column={column} sort={sort} dir={dir} onSort={toggleSort} />
                  ))}
                  <th>Source transaction</th>
                  <th>Posted</th>
                  <th className="num">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatDate(entry.transaction_date)}</td>
                    <td className="mono">{entry.account_code || '-'}</td>
                    <td>
                      {entry.account_id ? (
                        <Link to={`/accounts/${entry.account_id}`} className="table-link">
                          {entry.account_name || '-'}
                        </Link>
                      ) : (
                        entry.account_name || '-'
                      )}
                    </td>
                    <td>
                      {entry.narration || '-'}
                      {entry.reversal_of_id ? (
                        <div>
                          <Badge tone="amber">Reversal of #{entry.reversal_of_id}</Badge>
                        </div>
                      ) : null}
                    </td>
                    <td>{entry.reference || '-'}</td>
                    <td className="mono">{entry.voucher_no || '-'}</td>
                    <td className="num">
                      {entry.debit ? (
                        <span className="strong">
                          <ArrowDownLeft size={13} /> {formatMoney(entry.debit, currency)}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="num">
                      {entry.credit ? (
                        <span>
                          <ArrowUpRight size={13} /> {formatMoney(entry.credit, currency)}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td>
                      {entry.source_route ? (
                        <Link to={entry.source_route} className="table-link">
                          {entry.reference || entry.source_type}
                        </Link>
                      ) : (
                        entry.reference || entry.source_type || entry.source || '-'
                      )}
                      <div>
                        <Badge tone={entry.status === 'posted' ? 'green' : entry.status === 'draft' ? 'amber' : 'gray'}>
                          {entry.status}
                        </Badge>
                      </div>
                    </td>
                    <td>
                      {formatDateTime(entry.posted_at || entry.created_at)}
                      <div className="muted small">{entry.user_name || 'system'}</div>
                    </td>
                    <td className="num">
                      <div className="row-actions">
                        {canWrite && entry.voucher_no ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setVoucherModal({ entry })}
                          >
                            <Edit3 size={14} /> Edit
                          </button>
                        ) : null}
                        {canReverse && entry.status === 'posted' && !entry.reversal_of_id && !['sale', 'purchase'].includes(entry.source_type) ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setReversing(entry);
                              setReverseReason('');
                              setReverseDate(todayInput());
                              setReverseError(null);
                            }}
                          >
                            <RotateCcw size={14} /> Reverse
                          </button>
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

      {data?.account_summaries?.length > 1 ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Account summaries</h2>
              <p>Opening, period movement and closing balance for each selected account.</p>
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Account name</th>
                  <th>Classification</th>
                  <th className="num">Opening</th>
                  <th className="num">Debit</th>
                  <th className="num">Credit</th>
                  <th className="num">Closing</th>
                </tr>
              </thead>
              <tbody>
                {data.account_summaries.map((summary) => (
                  <tr key={summary.id}>
                    <td className="mono">{summary.code || '-'}</td>
                    <td>{summary.title}</td>
                    <td>{summary.classification}</td>
                    <td className="num">{formatMoney(summary.opening_balance)}</td>
                    <td className="num">{formatMoney(summary.debit)}</td>
                    <td className="num">{formatMoney(summary.credit)}</td>
                    <td className="num strong">{formatMoney(summary.closing_balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {voucherModal ? (
        <VoucherModal
          accounts={accounts}
          initial={voucherModal.entry || null}
          onClose={() => setVoucherModal(null)}
          onSaved={() => {
            setVoucherModal(null);
            setReloadKey((k) => k + 1);
          }}
        />
      ) : null}

      {reversing ? (
        <Modal
          title={`Reverse ledger entry #${reversing.id}`}
          subtitle="Posted entries are immutable. A reversal appends a new balancing entry linked to this one."
          onClose={() => setReversing(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setReversing(null)}>
                Cancel
              </button>
              <button type="submit" form="reverse-ledger-form" className="btn btn-primary" disabled={reverseBusy}>
                Post reversal
              </button>
            </>
          }
        >
          {reverseError ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {reverseError}
            </div>
          ) : null}
          <div className="detail-grid three">
            <div>
              <span>Account</span>
              <strong>
                {reversing.account_code} {reversing.account_name}
              </strong>
            </div>
            <div>
              <span>Amount</span>
              <strong>{formatMoney(reversing.debit || reversing.credit)}</strong>
              <span>{reversing.debit ? 'Debit' : 'Credit'}</span>
            </div>
            <div>
              <span>Narration</span>
              <strong className="small">{reversing.narration || '-'}</strong>
            </div>
          </div>
          <form id="reverse-ledger-form" onSubmit={submitReverse}>
            <label className="field">
              <span className="field-label">Reversal date</span>
              <input type="date" value={reverseDate} onChange={(e) => setReverseDate(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">
                Reason <em>*</em>
              </span>
              <textarea
                rows={3}
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                autoFocus
              />
            </label>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
