import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Edit3,
  Loader2,
  Plus,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react';
import { api, queryString } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';
import { Spinner } from '../components/Loading.jsx';
import { formatDateTime } from '../utils.js';

export default function ExpenseAccountsManagementPage() {
  const { has, isAdmin } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [expenseType, setExpenseType] = useState('');
  const [customType, setCustomType] = useState('');
  const [accountValue, setAccountValue] = useState('');
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ expense_type: '', account_id: '', active: true, allow_duplicate: false });
  const [editError, setEditError] = useState(null);
  const [editFields, setEditFields] = useState({});
  const [editBusy, setEditBusy] = useState(false);

  const canWrite = has('accounts.write');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api(`/expense-mappings${queryString({ include_archived: includeArchived ? 1 : undefined })}`)
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [includeArchived, reloadKey]);

  async function saveMapping(event) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    setFieldErrors({});
    const type = expenseType === '__custom' ? customType.trim() : expenseType;
    if (!type) {
      setFieldErrors({ expense_type: 'Select or enter an expense type.' });
      setFormError('Select or enter an expense type.');
      return;
    }
    if (!accountValue.trim()) {
      setFieldErrors({ account_id: 'Enter an account code or name.' });
      setFormError('Enter an account code or name.');
      return;
    }
    setSaving(true);
    try {
      const result = await api('/expense-mappings', {
        method: 'POST',
        body: {
          expense_type: type,
          account_code: accountValue.trim(),
          allow_duplicate: allowDuplicate,
        },
      });
      notify(`Mapped ${result.expense_type} to ${result.account_code} - ${result.account_name}.`);
      setExpenseType('');
      setCustomType('');
      setAccountValue('');
      setAllowDuplicate(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setFormError(err.message);
      setFieldErrors(err.fields || {});
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  function openEdit(row) {
    setEditing(row);
    setEditForm({
      expense_type: row.expense_type,
      account_id: String(row.account_id),
      active: row.active,
      allow_duplicate: false,
    });
    setEditError(null);
    setEditFields({});
  }

  async function saveEdit(event) {
    event.preventDefault();
    if (editBusy) return;
    setEditBusy(true);
    setEditError(null);
    setEditFields({});
    try {
      await api(`/expense-mappings/${editing.id}`, {
        method: 'PUT',
        body: {
          expense_type: editForm.expense_type.trim(),
          account_id: Number(editForm.account_id),
          active: editForm.active,
          allow_duplicate: editForm.allow_duplicate,
        },
      });
      notify('Expense account mapping updated.');
      setEditing(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setEditError(err.message);
      setEditFields(err.fields || {});
    } finally {
      setEditBusy(false);
    }
  }

  async function archiveRow(row) {
    try {
      await api(`/expense-mappings/${row.id}`, { method: 'DELETE' });
      notify(`Mapping ${row.expense_type} -> ${row.account_code} archived.`);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function restoreRow(row) {
    try {
      await api(`/expense-mappings/${row.id}/restore`, { method: 'POST' });
      notify(`Mapping ${row.expense_type} -> ${row.account_code} restored.`);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Expense management"
        title="Expense Accounts Management"
        subtitle="Map each expense type to an expense-classified Chart of Accounts account."
        actions={
          <div className="header-buttons">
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

      {canWrite && data ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>
                <ReceiptText size={17} /> Add expense account mapping
              </h2>
              <p>Enter an expense account code or name; the mapping is validated against the Chart of Accounts.</p>
            </div>
          </div>
          {formError ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {formError}
            </div>
          ) : null}
          <form className="movement-form" onSubmit={saveMapping}>
            <label className={`field ${fieldErrors.expense_type ? 'has-error' : ''}`}>
              <span className="field-label">
                Expense Type <em>*</em>
              </span>
              <select value={expenseType} onChange={(e) => setExpenseType(e.target.value)}>
                <option value="">Select expense type...</option>
                {(data.expense_types || []).map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
                <option value="__custom">Other (enter new type)...</option>
              </select>
              {fieldErrors.expense_type ? <span className="field-error">{fieldErrors.expense_type}</span> : null}
            </label>
            {expenseType === '__custom' ? (
              <label className={`field ${fieldErrors.expense_type ? 'has-error' : ''}`}>
                <span className="field-label">New expense type</span>
                <input
                  value={customType}
                  onChange={(e) => setCustomType(e.target.value)}
                  placeholder="e.g. Software Subscriptions"
                />
              </label>
            ) : null}
            <label className={`field movement-note ${fieldErrors.account_id ? 'has-error' : ''}`}>
              <span className="field-label">
                Account value (code or name) <em>*</em>
              </span>
              <input
                list="expense-account-options"
                value={accountValue}
                onChange={(e) => setAccountValue(e.target.value)}
                placeholder="e.g. 5000 or Rent Expense"
              />
              <datalist id="expense-account-options">
                {(data.accounts || []).map((account) => (
                  <option key={account.id} value={account.code || account.title}>
                    {account.code ? `${account.code} - ${account.title}` : account.title}
                  </option>
                ))}
              </datalist>
              {fieldErrors.account_id ? <span className="field-error">{fieldErrors.account_id}</span> : null}
            </label>
            {isAdmin ? (
              <label className="filter-check" title="Administrators may permit duplicate mappings">
                <input
                  type="checkbox"
                  checked={allowDuplicate}
                  onChange={(e) => setAllowDuplicate(e.target.checked)}
                />
                Allow duplicate
              </label>
            ) : null}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
              {saving ? 'Saving...' : 'Save'}
            </button>
          </form>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Saved expense mappings</h2>
            <p>Expense types with their mapped Chart of Accounts account codes.</p>
          </div>
          <Badge tone="blue">{data?.total ?? 0} mapping(s)</Badge>
        </div>
        {loading && !data ? (
          <Spinner label="Loading expense account mappings..." />
        ) : !data?.rows?.length ? (
          <p className="panel-empty">No expense account mappings have been saved yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Expense Type</th>
                  <th>Account Code</th>
                  <th>Account Name</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th className="num">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.expense_type}</strong>
                      {row.duplicate ? (
                        <div>
                          <Badge tone="amber">Duplicate allowed by admin</Badge>
                        </div>
                      ) : null}
                    </td>
                    <td className="mono">{row.account_code || '-'}</td>
                    <td>{row.account_name}</td>
                    <td>
                      <Badge tone={row.active ? 'green' : 'gray'}>{row.active ? 'Active' : 'Archived'}</Badge>
                      {row.account_active ? null : (
                        <div>
                          <Badge tone="red">Account archived</Badge>
                        </div>
                      )}
                    </td>
                    <td>
                      {formatDateTime(row.created_at)}
                      <div className="muted small">{row.created_by_name || 'system'}</div>
                    </td>
                    <td className="num">
                      {canWrite ? (
                        <div className="header-buttons" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openEdit(row)}
                            title="Edit mapping"
                          >
                            <Edit3 size={14} /> Edit
                          </button>
                          {row.active ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => archiveRow(row)}
                              title="Archive mapping"
                            >
                              <Archive size={14} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => restoreRow(row)}
                              title="Restore mapping"
                            >
                              <RotateCcw size={14} />
                            </button>
                          )}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing ? (
        <Modal
          title={`Edit mapping - ${editing.expense_type}`}
          subtitle="Changes are validated against the Chart of Accounts."
          onClose={() => setEditing(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" form="edit-mapping-form" className="btn btn-primary" disabled={editBusy}>
                {editBusy ? <Loader2 size={15} className="spin" /> : <Plus size={15} />} Save changes
              </button>
            </>
          }
        >
          {editError ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {editError}
            </div>
          ) : null}
          <form id="edit-mapping-form" onSubmit={saveEdit}>
            <label className={`field ${editFields.expense_type ? 'has-error' : ''}`}>
              <span className="field-label">Expense type</span>
              <input
                value={editForm.expense_type}
                onChange={(e) => setEditForm({ ...editForm, expense_type: e.target.value })}
              />
              {editFields.expense_type ? <span className="field-error">{editFields.expense_type}</span> : null}
            </label>
            <label className={`field ${editFields.account_id ? 'has-error' : ''}`}>
              <span className="field-label">Expense account</span>
              <select
                value={editForm.account_id}
                onChange={(e) => setEditForm({ ...editForm, account_id: e.target.value })}
              >
                {(data?.accounts || []).map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.code ? `${account.code} - ` : ''}
                    {account.title}
                  </option>
                ))}
                {!data?.accounts?.some((a) => String(a.id) === String(editForm.account_id)) ? (
                  <option value={editForm.account_id}>
                    {editing.account_code} - {editing.account_name}
                  </option>
                ) : null}
              </select>
              {editFields.account_id ? <span className="field-error">{editFields.account_id}</span> : null}
            </label>
            <label className="filter-check">
              <input
                type="checkbox"
                checked={editForm.active}
                onChange={(e) => setEditForm({ ...editForm, active: e.target.checked })}
              />
              Active
            </label>
            {isAdmin ? (
              <label className="filter-check">
                <input
                  type="checkbox"
                  checked={editForm.allow_duplicate}
                  onChange={(e) => setEditForm({ ...editForm, allow_duplicate: e.target.checked })}
                />
                Allow duplicate mapping
              </label>
            ) : null}
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
