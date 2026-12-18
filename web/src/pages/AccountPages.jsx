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
      setFormError('Enter an amount greater than zero.');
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
      notify('Account movement posted.');
    } catch (err) {
      setFormError(err.message);
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading && !data) return <Spinner label="Loading account ledger…" />;
  if (error && !data) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} />
        <div>
          <strong>Could not load the account</strong>
          <p>{error.message}</p>
        </div>
        <Link to={listPath} className="btn btn-secondary">
          Back to list
        </Link>
      </div>
    );
  }

  const account = data.account;
  const totals = data.totals;

  return (
    <div>
      <PageHeader
        eyebrow="Chart of accounts"
        title={account.title}
        subtitle={account.code ? `Account code ${account.code}` : 'Account ledger and balance movements'}
        backTo={listPath}
        backLabel="Back to accounts"
        actions={
          canWrite ? (
            <Link to={`${basePath}/${account.id}/edit`} className="btn btn-secondary">
              <Edit3 size={16} /> Edit account
            </Link>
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
              <Badge tone={TONES[account.classification] || 'gray'}>{account.classification}</Badge>
              {account.is_expense ? <Badge tone="red">Expense</Badge> : null}
              {account.is_shareholder ? <Badge tone="teal">Shareholder</Badge> : null}
              {!account.active ? <Badge tone="gray">Archived</Badge> : null}
            </div>
            <h2>{account.title}</h2>
            <p>{account.parent_label ? `Parent account: ${account.parent_label}` : 'Top-level account'}</p>
          </div>
        </div>
        <div className="account-balance">
          <span>Current balance · {totals.normal_side} normal</span>
          <strong className={totals.balance < 0 ? 'text-warning' : ''}>{formatMoney(totals.balance, currency)}</strong>
          <div className="balance-split">
            <span>
              Debit <strong>{formatMoney(totals.debit, currency)}</strong>
            </span>
            <span>
              Credit <strong>{formatMoney(totals.credit, currency)}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="detail-grid three">
        <div>
          <span>Opening balance</span>
          <strong>{formatMoney(account.opening_balance, currency)}</strong>
        </div>
        <div>
          <span>Movements</span>
          <strong>{data.total.toLocaleString()}</strong>
        </div>
        <div>
          <span>Classification</span>
          <strong>{account.classification}</strong>
        </div>
      </div>

      {canWrite ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>
                <Plus size={17} /> Post a balance movement
              </h2>
              <p>Movements are append-only and recorded with actor, time and optional note.</p>
            </div>
          </div>
          {formError ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {formError}
            </div>
          ) : null}
          <form className="movement-form" onSubmit={postMovement}>
            <label className="field">
              <span className="field-label">Amount</span>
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
              <span className="field-label">Direction</span>
              <select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })}>
                <option value="debit">Debit</option>
                <option value="credit">Credit</option>
              </select>
            </label>
            <label className="field movement-note">
              <span className="field-label">Note</span>
              <input
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="Purpose of this movement"
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
              {saving ? 'Posting…' : 'Post movement'}
            </button>
          </form>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Ledger movements</h2>
            <p>Newest first. Opening balances are shown as their own movement.</p>
          </div>
          <button type="button" className="icon-btn" onClick={load} title="Refresh" aria-label="Refresh ledger movements">
            <RefreshCw size={15} className={loading ? 'spin' : ''} aria-hidden="true" />
          </button>
        </div>
        {!data.movements.length ? (
          <p className="panel-empty">No movements have been posted to this account.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Direction</th>
                  <th className="num">Amount</th>
                  <th>Source</th>
                  <th>Note</th>
                  <th>User</th>
                </tr>
              </thead>
              <tbody>
                {data.movements.map((movement) => (
                  <tr key={movement.id}>
                    <td>{formatDateTime(movement.created_at)}</td>
                    <td>
                      <Badge tone={movement.direction === 'debit' ? 'blue' : 'amber'}>
                        {movement.direction === 'debit' ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                        {movement.direction}
                      </Badge>
                    </td>
                    <td className="num strong">{formatMoney(movement.amount, currency)}</td>
                    <td>{movement.source}</td>
                    <td>{movement.note || '—'}</td>
                    <td>{movement.user_name || 'system'}</td>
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
