import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  BookOpen,
  Edit3,
  Landmark,
  Plus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { api, queryString } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';
import { Spinner } from '../components/Loading.jsx';
import { formatMoney } from '../utils.js';

const GROUP_ORDER = [
  { key: 'Asset', label: 'Assets', tone: 'blue' },
  { key: 'Income', label: 'Income', tone: 'green' },
  { key: 'Expense', label: 'Expenses', tone: 'red' },
  { key: 'Liability', label: 'Liabilities', tone: 'amber' },
  { key: 'Equity', label: 'Equity', tone: 'purple' },
];

function flattenGroup(nodes) {
  const out = [];
  const walk = (list, depth) => {
    for (const node of list) {
      out.push({ node, depth });
      if (node.children?.length) walk(node.children, depth + 1);
    }
  };
  walk(nodes || [], 0);
  return out;
}

export default function ChartOfAccountsPage() {
  const { has } = useAuth();
  const { notify } = useToast();
  const [includeArchived, setIncludeArchived] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [archiving, setArchiving] = useState(null);
  const [busy, setBusy] = useState(false);

  const canWrite = has('accounts.write');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api(`/accounts/tree${queryString({ include_archived: includeArchived ? 1 : undefined })}`)
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [includeArchived, reloadKey]);

  async function archiveAccount() {
    if (!archiving) return;
    setBusy(true);
    try {
      await api(`/accounts/${archiving.id}`, { method: 'DELETE' });
      notify(`Account ${archiving.title} archived. Posted ledger entries are preserved.`);
      setArchiving(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function restoreAccount(account) {
    try {
      await api(`/accounts/${account.id}/restore`, { method: 'POST' });
      notify(`Account ${account.title} restored.`);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const grouped = data?.grouped || {};
  const shareholder = grouped.Shareholder || [];
  const equityNodes = [...(grouped.Equity || []), ...shareholder];

  return (
    <div>
      <PageHeader
        eyebrow="Accounts"
        title="Chart of Accounts"
        subtitle="Separate account codes and names, parent-child hierarchy, unique codes and archive-safe deletion."
        actions={
          <div className="header-buttons">
            {canWrite ? (
              <Link to="/accounts/new" className="btn btn-primary">
                <Plus size={16} /> Add account
              </Link>
            ) : null}
            <label className="filter-check">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />
              Show archived
            </label>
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

      {loading && !data ? <Spinner label="Loading Chart of Accounts..." /> : null}

      {data ? (
        <>
          <div className="detail-grid">
            <div>
              <span>Total accounts</span>
              <strong>{data.total}</strong>
            </div>
            {GROUP_ORDER.map((group) => (
              <div key={group.key}>
                <span>{group.label}</span>
                <strong>{(grouped[group.key] || []).length}</strong>
              </div>
            ))}
            {shareholder.length ? (
              <div>
                <span>Shareholder (under Equity)</span>
                <strong>{shareholder.length}</strong>
              </div>
            ) : null}
          </div>

          {GROUP_ORDER.map((group) => {
            const nodes = group.key === 'Equity' ? equityNodes : grouped[group.key] || [];
            if (!nodes.length) return null;
            const rows = flattenGroup(nodes);
            return (
              <section className="panel" key={group.key}>
                <div className="panel-head">
                  <div>
                    <h2>
                      <Landmark size={17} /> {group.label}
                    </h2>
                    <p>{rows.length} account(s) in this grouping.</p>
                  </div>
                  <Badge tone={group.tone}>{group.label}</Badge>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Account Code</th>
                        <th>Account Name</th>
                        <th>Classification</th>
                        <th className="num">Opening balance</th>
                        <th className="num">Ledger entries</th>
                        <th>Flags</th>
                        <th className="num">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ node, depth }) => (
                        <tr key={node.id} className={!node.active ? 'row-archived' : ''}>
                          <td className="mono">{node.code || '-'}</td>
                          <td>
                            <span style={{ paddingLeft: depth * 18 }}>
                              {depth > 0 ? <span className="muted">└ </span> : null}
                              <Link to={`/accounts/${node.id}`} className="table-link">
                                {node.title}
                              </Link>
                            </span>
                          </td>
                          <td>
                            <Badge tone={group.tone}>{node.classification}</Badge>
                          </td>
                          <td className="num">{formatMoney(node.opening_balance)}</td>
                          <td className="num">
                            {node.ledger_entry_count}
                            {node.ledger_entry_count > 0 ? (
                              <div className="muted small">Posted references - archive only</div>
                            ) : null}
                          </td>
                          <td>
                            {node.is_expense ? <Badge tone="red">Expense</Badge> : null}{' '}
                            {node.is_shareholder ? <Badge tone="teal">Shareholder</Badge> : null}{' '}
                            {!node.active ? <Badge tone="gray">Archived</Badge> : null}
                          </td>
                          <td className="num">
                            <div className="header-buttons" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                              <Link to={`/accounts/${node.id}`} className="btn btn-secondary btn-sm" title="Open ledger">
                                <BookOpen size={14} />
                              </Link>
                              {canWrite ? (
                                <Link
                                  to={`/accounts/${node.id}/edit`}
                                  className="btn btn-secondary btn-sm"
                                  title="Edit account"
                                >
                                  <Edit3 size={14} />
                                </Link>
                              ) : null}
                              {canWrite && node.active ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  title="Archive account"
                                  onClick={() => setArchiving(node)}
                                >
                                  <Archive size={14} />
                                </button>
                              ) : null}
                              {canWrite && !node.active ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  title="Restore account"
                                  onClick={() => restoreAccount(node)}
                                >
                                  <RotateCcw size={14} />
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </>
      ) : null}

      {archiving ? (
        <Modal
          title={`Archive ${archiving.title}`}
          subtitle="Accounts are deactivated rather than deleted so historical ledger entries keep their account reference."
          onClose={() => setArchiving(null)}
          danger
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setArchiving(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={archiveAccount} disabled={busy}>
                <Archive size={15} /> Archive account
              </button>
            </>
          }
        >
          {archiving.ledger_entry_count > 0 ? (
            <div className="alert alert-warning">
              <AlertCircle size={17} />
              <div>
                <strong>This account has {archiving.ledger_entry_count} ledger entry(ies).</strong>
                <p>Deletion is not allowed. Archiving hides it from new postings while preserving posted history.</p>
              </div>
            </div>
          ) : (
            <p>This account has no ledger entries and will be hidden from new postings.</p>
          )}
          {archiving.mapping_count > 0 ? (
            <div className="alert alert-warning">
              <AlertCircle size={17} />
              <div>
                <strong>{archiving.mapping_count} active expense mapping(s) use this account.</strong>
                <p>Update those mappings if the account should no longer be selected for expenses.</p>
              </div>
            </div>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
