import { useTranslation } from 'react-i18next';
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
import { useMetaT } from '../i18n/meta.js';

const SORTABLE = [
  { key: 'date', labelKey: 'date' },
  { key: 'account_code', labelKey: 'code' },
  { key: 'account_name', labelKey: 'accountName' },
  { key: 'narration', labelKey: 'narration' },
  { key: 'reference', labelKey: 'reference' },
  { key: 'voucher_no', labelKey: 'voucherSerialNumber' },
  { key: 'debit', labelKey: 'debit', num: true },
  { key: 'credit', labelKey: 'credit', num: true },
];

const STATUS_LABEL_KEYS = {
  posted: 'ledger.allStatusesPosted',
  draft: 'ledger.allStatusesDraft',
  reversed: 'ledger.allStatusesReversed',
};

const SOURCE_LABEL_KEYS = {
  sale: 'ledger.sourceSale',
  purchase: 'ledger.sourcePurchase',
  opening: 'ledger.sourceOpening',
  opening_adjustment: 'ledger.sourceOpeningAdjustment',
  manual: 'ledger.sourceManual',
  reversal: 'ledger.sourceReversal',
  sale_cancel: 'ledger.sourceSaleCancel',
  purchase_cancel: 'ledger.sourcePurchaseCancel',
};

function SortHeader({ column, sort, dir, onSort }) {
  const { t } = useTranslation();
  const active = sort === column.key;
  return (
    <th className={`${column.num ? 'num' : ''} sortable ${active ? 'sorted' : ''}`}>
      <button type="button" onClick={() => onSort(column.key)}>
        {t(`ledger.${column.labelKey}`)}
        {active ? <span className="sort-indicator">{dir === 'asc' ? ' ^' : ' v'}</span> : null}
      </button>
    </th>
  );
}

function VoucherModal({ accounts, initial, onClose, onSaved }) {
  const { t } = useTranslation();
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
      notify(editMode ? t('ledger.voucherUpdated') : t('ledger.voucherCreated'));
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
      title={editMode ? t('ledger.editVoucherTitle', { no: initial.voucher_no }) : t('ledger.newGeneralVoucher')}
      subtitle={t("ledger.eachGeneralVoucherHasAUniqueSerial")}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("ledger.cancel")}{' '}</button>
          <button type="submit" form="voucher-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Loader2 size={15} className="spin" /> : editMode ? <Edit3 size={15} /> : <Plus size={15} />}
            {saving ? t('ledger.saving') : editMode ? t('ledger.saveVoucher') : t('ledger.createVoucher')}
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
            <span className="field-label">{t("ledger.voucherSerialNumber")}</span>
            <input
              value={form.voucher_no}
              onChange={(e) => update('voucher_no', e.target.value)}
              placeholder={editMode ? t('ledger.enterVoucherSerial') : t('ledger.leaveBlankAuto')}
            />
            {fieldErrors.voucher_no ? <span className="field-error">{fieldErrors.voucher_no}</span> : null}
          </label>
          <label className={`field ${fieldErrors.transaction_date ? 'has-error' : ''}`}>
            <span className="field-label">{t("ledger.date")}{' '}<em>*</em>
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
            <span className="field-label">{t("ledger.account")}{' '}<em>*</em>
            </span>
            <select
              value={form.account_id}
              onChange={(e) => update('account_id', e.target.value)}
              required
            >
              <option value="">{t("ledger.selectAccount")}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code ? `${account.code} - ` : ''}
                  {account.title}
                  {!account.active ? t('ledger.archivedSuffix') : ''}
                </option>
              ))}
            </select>
            {fieldErrors.account_id ? <span className="field-error">{fieldErrors.account_id}</span> : null}
          </label>
          <label className={`field ${fieldErrors.direction ? 'has-error' : ''}`}>
            <span className="field-label">{t("ledger.direction")}{' '}<em>*</em>
            </span>
            <select
              value={form.direction}
              onChange={(e) => update('direction', e.target.value)}
              required
            >
              <option value="debit">{t("ledger.debit")}</option>
              <option value="credit">{t("ledger.credit")}</option>
            </select>
            {fieldErrors.direction ? <span className="field-error">{fieldErrors.direction}</span> : null}
          </label>
          <label className={`field ${fieldErrors.amount ? 'has-error' : ''}`}>
            <span className="field-label">{t("ledger.amount")}{' '}<em>*</em>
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
            <span className="field-label">{t("ledger.reference")}</span>
            <input
              value={form.reference}
              onChange={(e) => update('reference', e.target.value)}
              placeholder={t("ledger.optionalReference")}
            />
          </label>
          <label className="field field-full">
            <span className="field-label">{t("ledger.narration")}</span>
            <textarea
              rows={3}
              value={form.note}
              onChange={(e) => update('note', e.target.value)}
              placeholder={t("ledger.describeThisGeneralVoucher")}
            />
          </label>
        </div>
      </form>
    </Modal>
  );
}

export default function GeneralLedgerPage() {
  const { t } = useTranslation();
  const mt = useMetaT();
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
      notify(t('ledger.exportedAs', { format: format.toUpperCase() }));
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function submitReverse(event) {
    event.preventDefault();
    if (reverseReason.trim().length < 3) {
      setReverseError(t('ledger.reasonAtLeast3'));
      return;
    }
    setReverseBusy(true);
    setReverseError(null);
    try {
      await api(`/ledger/entries/${reversing.id}/reverse`, {
        method: 'POST',
        body: { reason: reverseReason.trim(), transaction_date: reverseDate },
      });
      notify(t('ledger.reversalPosted'));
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
        eyebrow={t("ledger.accounts")}
        title={t("ledger.generalLedger")}
        subtitle={t("ledger.accountWisePostedEntriesWithDateFilters")}
        actions={
          <div className="header-buttons">
            {canWrite ? (
              <button type="button" className="btn btn-primary" onClick={() => setVoucherModal({})}>
                <Plus size={15} />{' '}{t("ledger.newVoucher")}{' '}</button>
            ) : null}
            {canExport ? (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => exportLedger('csv')}>
                  <FileSpreadsheet size={15} />{' '}{t("ledger.exportCsv")}{' '}</button>
                <button type="button" className="btn btn-secondary" onClick={() => exportLedger('pdf')}>
                  <FileText size={15} />{' '}{t("ledger.exportPdf")}{' '}</button>
              </>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} />{' '}{t("ledger.refresh")}{' '}</button>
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
              <Filter size={17} />{' '}{t("ledger.filters")}{' '}</h2>
            <p>{t("ledger.selectOneAccountACodeRangeOr")}</p>
          </div>
        </div>
        <div className="form-grid two">
          <label className="field">
            <span className="field-label">{t("ledger.account")}</span>
            <select
              value={accountId}
              onChange={(e) => changeFilter(setAccountId, e.target.value)}
            >
              <option value="">{t("ledger.allAccountsRangeBelow")}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code ? `${account.code} - ` : ''}
                  {account.title}
                  {!account.active ? t('ledger.archivedSuffix') : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="form-grid two">
            <label className="field">
              <span className="field-label">{t("ledger.fromAccountCode")}</span>
              <select
                value={accountFrom}
                disabled={Boolean(accountId)}
                onChange={(e) => changeFilter(setAccountFrom, e.target.value)}
              >
                <option value="">{t("ledger.start")}</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.code || ''} disabled={!account.code}>
                    {account.code ? `${account.code} - ${account.title}` : account.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">{t("ledger.toAccountCode")}</span>
              <select
                value={accountTo}
                disabled={Boolean(accountId)}
                onChange={(e) => changeFilter(setAccountTo, e.target.value)}
              >
                <option value="">{t("ledger.end")}</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.code || ''} disabled={!account.code}>
                    {account.code ? `${account.code} - ${account.title}` : account.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span className="field-label">{t("ledger.fromDate")}</span>
            <input
              type="date"
              value={from}
              onChange={(e) => changeFilter(setFrom, e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">{t("ledger.toDate")}</span>
            <input type="date" value={to} onChange={(e) => changeFilter(setTo, e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{t("ledger.status")}</span>
            <select value={status} onChange={(e) => changeFilter(setStatus, e.target.value)}>
              <option value="">{t("ledger.allStatuses")}</option>
              <option value="posted">{t("ledger.posted")}</option>
              <option value="draft">{t("ledger.draftUnposted")}</option>
              <option value="reversed">{t("ledger.reversed")}</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">{t("ledger.sourceType")}</span>
            <select value={sourceType} onChange={(e) => changeFilter(setSourceType, e.target.value)}>
              <option value="">{t("ledger.allSources")}</option>
              <option value="sale">{t("ledger.sale")}</option>
              <option value="purchase">{t("ledger.purchase")}</option>
              <option value="opening">{t("ledger.openingBalance")}</option>
              <option value="opening_adjustment">{t("ledger.openingAdjustment")}</option>
              <option value="manual">{t("ledger.manualMovement")}</option>
              <option value="reversal">{t("ledger.reversal")}</option>
              <option value="sale_cancel">{t("ledger.saleCancellation")}</option>
              <option value="purchase_cancel">{t("ledger.purchaseCancellation")}</option>
            </select>
          </label>
          <label className="field field-full">
            <span className="field-label">{t("ledger.searchNarrationReferenceVoucherSerialOrAccount")}</span>
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t("ledger.searchByVoucherSerialNarrationReferenceOr")}
            />
          </label>
        </div>
      </section>

      {data ? (
        <div className="detail-grid">
          <div>
            <span>{t("ledger.openingBalance")}</span>
            <strong>{formatMoney(data.totals.opening_balance, currency)}</strong>
          </div>
          <div>
            <span>{t("ledger.periodDebitTotal")}</span>
            <strong className="strong">{formatMoney(data.totals.debit, currency)}</strong>
          </div>
          <div>
            <span>{t("ledger.periodCreditTotal")}</span>
            <strong>{formatMoney(data.totals.credit, currency)}</strong>
          </div>
          <div>
            <span>{t("ledger.closingBalance")}</span>
            <strong>{formatMoney(data.totals.closing_balance, currency)}</strong>
          </div>
          <div>
            <span>{t("ledger.entriesMatched")}</span>
            <strong>{Number(data.total).toLocaleString()}</strong>
          </div>
        </div>
      ) : null}

      <div className="table-card">
        {loading && !data ? (
          <Spinner label={t("ledger.loadingGeneralLedger")} />
        ) : !data?.entries?.length ? (
          <div className="empty-state">
            <h3>{t("ledger.noLedgerEntriesFound")}</h3>
            <p>{t("ledger.noPostedEntriesMatchTheSelectedAccount")}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  {SORTABLE.map((column) => (
                    <SortHeader key={column.key} column={column} sort={sort} dir={dir} onSort={toggleSort} />
                  ))}
                  <th>{t("ledger.sourceTransaction")}</th>
                  <th>{t("ledger.posted")}</th>
                  <th className="num">{t("ledger.actions")}</th>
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
                          <Badge tone="amber">{t("ledger.reversalOf")}{entry.reversal_of_id}</Badge>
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
                          {entry.reference || (SOURCE_LABEL_KEYS[entry.source_type] ? t(SOURCE_LABEL_KEYS[entry.source_type]) : entry.source_type)}
                        </Link>
                      ) : (
                        entry.reference || (SOURCE_LABEL_KEYS[entry.source_type] ? t(SOURCE_LABEL_KEYS[entry.source_type]) : entry.source_type) || entry.source || '-'
                      )}
                      <div>
                        <Badge tone={entry.status === 'posted' ? 'green' : entry.status === 'draft' ? 'amber' : 'gray'}>
                          {STATUS_LABEL_KEYS[entry.status] ? t(STATUS_LABEL_KEYS[entry.status]) : entry.status}
                        </Badge>
                      </div>
                    </td>
                    <td>
                      {formatDateTime(entry.posted_at || entry.created_at)}
                      <div className="muted small">{entry.user_name || t('common.system')}</div>
                    </td>
                    <td className="num">
                      <div className="row-actions">
                        {canWrite && entry.voucher_no ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setVoucherModal({ entry })}
                          >
                            <Edit3 size={14} />{' '}{t("ledger.edit")}{' '}</button>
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
                            <RotateCcw size={14} />{' '}{t("ledger.reverse")}{' '}</button>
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
              <h2>{t("ledger.accountSummaries")}</h2>
              <p>{t("ledger.openingPeriodMovementAndClosingBalanceFor")}</p>
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>{t("ledger.code")}</th>
                  <th>{t("ledger.accountName")}</th>
                  <th>{t("ledger.classification")}</th>
                  <th className="num">{t("ledger.opening")}</th>
                  <th className="num">{t("ledger.debit")}</th>
                  <th className="num">{t("ledger.credit")}</th>
                  <th className="num">{t("ledger.closing")}</th>
                </tr>
              </thead>
              <tbody>
                {data.account_summaries.map((summary) => (
                  <tr key={summary.id}>
                    <td className="mono">{summary.code || '-'}</td>
                    <td>{summary.title}</td>
                    <td>{mt(summary.classification)}</td>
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
          title={t('ledger.reverseEntryTitle', { id: reversing.id })}
          subtitle={t("ledger.postedEntriesAreImmutableAReversalAppends")}
          onClose={() => setReversing(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setReversing(null)}>{t("ledger.cancel")}{' '}</button>
              <button type="submit" form="reverse-ledger-form" className="btn btn-primary" disabled={reverseBusy}>{t("ledger.postReversal")}{' '}</button>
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
              <span>{t("ledger.account")}</span>
              <strong>
                {reversing.account_code} {reversing.account_name}
              </strong>
            </div>
            <div>
              <span>{t("ledger.amount")}</span>
              <strong>{formatMoney(reversing.debit || reversing.credit)}</strong>
              <span>{reversing.debit ? t('ledger.debit') : t('ledger.credit')}</span>
            </div>
            <div>
              <span>{t("ledger.narration")}</span>
              <strong className="small">{reversing.narration || '-'}</strong>
            </div>
          </div>
          <form id="reverse-ledger-form" onSubmit={submitReverse}>
            <label className="field">
              <span className="field-label">{t("ledger.reversalDate")}</span>
              <input type="date" value={reverseDate} onChange={(e) => setReverseDate(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">{t("ledger.reason")}{' '}<em>*</em>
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
