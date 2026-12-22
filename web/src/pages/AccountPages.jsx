import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Landmark, ArrowDownLeft, ArrowUpRight, Loader2, AlertCircle, Plus, RefreshCw, Edit3 } from 'lucide-react';
import { api, queryString } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Badge from '../components/Badge.jsx';
import Pagination from '../components/Pagination.jsx';
import ResourceForm from '../components/ResourceForm.jsx';
import { Spinner } from '../components/Loading.jsx';
import { formatDateTime, formatMoney } from '../utils.js';
import { useMetaT } from '../i18n/meta.js';

const TONES = { Asset: 'blue', Liability: 'amber', Equity: 'purple', Income: 'green', Expense: 'red', Shareholder: 'teal' };

const RESOURCE_BY_BASE_PATH = {
  '/accounts': 'accounts',
  '/expense-accounts': 'expenseAccounts',
  '/shareholders-accounts': 'shareholderAccounts',
};

export function AccountFormPage({ basePath = '/accounts' }) {
  const { id } = useParams();
  const resourceKey = RESOURCE_BY_BASE_PATH[basePath] || 'accounts';
  return <ResourceForm resourceKey={resourceKey} basePath={basePath} recordId={id ? Number(id) : undefined} />;
}

export function AccountLedgerPage({ listPath = '/accounts', basePath = '/accounts' }) {
  const { t } = useTranslation();
  const mt = useMetaT();
  const { id } = useParams();
  const { has } = useAuth();
  const { settings } = useMeta();
  const { notify } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [form, setForm] = useState({ amount: '', direction: 'debit', note: '' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const currency = settings.currency || 'PKR';
  const canWrite = has('accounts.write');

  function load() {
    setLoading(true);
    setError(null);
    api(`/accounts/${id}/ledger${queryString({ page, pageSize })}`)
      .then((result) => setData(result))
      .catch((err) => setError(err))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, page, pageSize]);

  async function postMovement(event) {
    event.preventDefault();
    if (saving) return;
    const amount = Number(form.amount);
    if (!amount || amount <= 0) {
      setFormError(t('accounts.enterAmountGreaterThanZero'));
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const result = await api(`/accounts/${id}/movements`, {
        method: 'POST',
        body: { amount, direction: form.direction, note: form.note.trim() },
      });
      setData(result);
      setForm({ amount: '', direction: form.direction, note: '' });
      setPage(1);
      notify(t('accounts.accountMovementPosted'));
    } catch (err) {
      setFormError(err.message);
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading && !data) return <Spinner label={t("accounts.loadingAccountLedger")} />;
  if (error && !data) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} />
        <div>
          <strong>{t("accounts.couldNotLoadTheAccount")}</strong>
          <p>{error.message}</p>
        </div>
        <Link to={listPath} className="btn btn-secondary">{t("accounts.backToList")}{' '}</Link>
      </div>
    );
  }

  const account = data.account;
  const totals = data.totals;

  return (
    <div>
      <PageHeader
        eyebrow={t("accounts.chartOfAccounts")}
        title={account.title}
        subtitle={account.code ? t('accounts.accountCodeSubtitle', { code: account.code }) : t('accounts.ledgerAndBalanceMovements')}
        backTo={listPath}
        backLabel={t('accounts.backToAccounts')}
        actions={
          canWrite ? (
            <Link to={`${basePath}/${account.id}/edit`} className="btn btn-secondary">
              <Edit3 size={16} />{' '}{t("accounts.editAccount")}{' '}</Link>
          ) : null
        }
      />

      <div className="account-hero">
        <div className="account-hero-main">
          <span className="account-icon">
            <Landmark size={24} />
          </span>
          <div>
            <div className="account-tags">
              <Badge tone={TONES[account.classification] || 'gray'}>{mt(account.classification)}</Badge>
              {account.is_expense ? <Badge tone="red">{t("accounts.expense")}</Badge> : null}
              {account.is_shareholder ? <Badge tone="teal">{t("accounts.shareholder")}</Badge> : null}
              {!account.active ? <Badge tone="gray">{t("accounts.archived")}</Badge> : null}
            </div>
            <h2>{account.title}</h2>
            <p>{account.parent_label ? t('accounts.parentAccount', { name: account.parent_label }) : t('accounts.topLevelAccount')}</p>
          </div>
        </div>
        <div className="account-balance">
          <span>{t("accounts.currentBalance")}{' '}{mt(totals.normal_side)}{' '}{t("accounts.normal")}</span>
          <strong className={totals.balance < 0 ? 'text-warning' : ''}>{formatMoney(totals.balance, currency)}</strong>
          <div className="balance-split">
            <span>{t("accounts.debit")}{' '}<strong>{formatMoney(totals.debit, currency)}</strong>
            </span>
            <span>{t("accounts.credit")}{' '}<strong>{formatMoney(totals.credit, currency)}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="detail-grid three">
        <div>
          <span>{t("accounts.openingBalance")}</span>
          <strong>{formatMoney(account.opening_balance, currency)}</strong>
        </div>
        <div>
          <span>{t("accounts.movements")}</span>
          <strong>{data.total.toLocaleString()}</strong>
        </div>
        <div>
          <span>{t("accounts.classification")}</span>
          <strong>{mt(account.classification)}</strong>
        </div>
      </div>

      {canWrite ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>
                <Plus size={17} />{' '}{t("accounts.postABalanceMovement")}{' '}</h2>
              <p>{t("accounts.movementsAreAppendOnlyAndRecordedWith")}</p>
            </div>
          </div>
          {formError ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {formError}
            </div>
          ) : null}
          <form className="movement-form" onSubmit={postMovement}>
            <label className="field">
              <span className="field-label">{t("accounts.amount")}</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="0.00"
              />
            </label>
            <label className="field">
              <span className="field-label">{t("accounts.direction")}</span>
              <select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })}>
                <option value="debit">{t("accounts.debit")}</option>
                <option value="credit">{t("accounts.credit")}</option>
              </select>
            </label>
            <label className="field movement-note">
              <span className="field-label">{t("accounts.note")}</span>
              <input
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder={t("accounts.purposeOfThisMovement")}
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
              {saving ? t('accounts.posting') : t('accounts.postMovement')}
            </button>
          </form>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>{t("accounts.ledgerMovements")}</h2>
            <p>{t("accounts.newestFirstOpeningBalancesAreShownAs")}</p>
          </div>
          <button type="button" className="icon-btn" onClick={load} title={t("accounts.refresh")} aria-label={t("accounts.refreshLedgerMovements")}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} aria-hidden="true" />
          </button>
        </div>
        {!data.movements.length ? (
          <p className="panel-empty">{t("accounts.noMovementsHaveBeenPostedToThis")}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("accounts.when")}</th>
                  <th>{t("accounts.direction")}</th>
                  <th className="num">{t("accounts.amount")}</th>
                  <th>{t("accounts.source")}</th>
                  <th>{t("accounts.note")}</th>
                  <th>{t("accounts.user")}</th>
                </tr>
              </thead>
              <tbody>
                {data.movements.map((movement) => (
                  <tr key={movement.id}>
                    <td>{formatDateTime(movement.created_at)}</td>
                    <td>
                      <Badge tone={movement.direction === 'debit' ? 'blue' : 'amber'}>
                        {movement.direction === 'debit' ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                        {mt(movement.direction)}
                      </Badge>
                    </td>
                    <td className="num strong">{formatMoney(movement.amount, currency)}</td>
                    <td>{mt(movement.source)}</td>
                    <td>{movement.note || '—'}</td>
                    <td>{movement.user_name || t('common.system')}</td>
                  </tr>
                ))}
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
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        ) : null}
      </section>
    </div>
  );
}
