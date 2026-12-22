import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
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
      setFieldErrors({ expense_type: t('accounts.enterExpenseType') });
      setFormError(t('accounts.enterExpenseType'));
      return;
    }
    if (!accountValue.trim()) {
      setFieldErrors({ account_id: t('accounts.enterAccountCodeOrName') });
      setFormError(t('accounts.enterAccountCodeOrName'));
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
      notify(t('accounts.mappedExpenseType', { type: result.expense_type, code: result.account_code, name: result.account_name }));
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
      notify(t('accounts.mappingUpdated'));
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
      notify(t('accounts.mappingArchived', { type: row.expense_type, code: row.account_code }));
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function restoreRow(row) {
    try {
      await api(`/expense-mappings/${row.id}/restore`, { method: 'POST' });
      notify(t('accounts.mappingRestored', { type: row.expense_type, code: row.account_code }));
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow={t("accounts.expenseManagement")}
        title={t("accounts.expenseAccountsManagement")}
        subtitle={t("accounts.mapEachExpenseTypeToAnExpense")}
        actions={
          <div className="header-buttons">
            <label className="filter-check">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />{t("accounts.showArchived")}{' '}</label>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} />{' '}{t("accounts.refresh")}{' '}</button>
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
                <ReceiptText size={17} />{' '}{t("accounts.addExpenseAccountMapping")}{' '}</h2>
              <p>{t("accounts.enterAnExpenseAccountCodeOrName")}</p>
            </div>
          </div>
          {formError ? (
            <div className="alert alert-error">
              <AlertCircle size={17} /> {formError}
            </div>
          ) : null}
          <form className="movement-form" onSubmit={saveMapping}>
            <label className={`field ${fieldErrors.expense_type ? 'has-error' : ''}`}>
              <span className="field-label">{t("accounts.expenseType")}{' '}<em>*</em>
              </span>
              <select value={expenseType} onChange={(e) => setExpenseType(e.target.value)}>
                <option value="">{t("accounts.selectExpenseType")}</option>
                {(data.expense_types || []).map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
                <option value="__custom">{t("accounts.otherEnterNewType")}</option>
              </select>
              {fieldErrors.expense_type ? <span className="field-error">{fieldErrors.expense_type}</span> : null}
            </label>
            {expenseType === '__custom' ? (
              <label className={`field ${fieldErrors.expense_type ? 'has-error' : ''}`}>
                <span className="field-label">{t("accounts.newExpenseType")}</span>
                <input
                  value={customType}
                  onChange={(e) => setCustomType(e.target.value)}
                  placeholder={t("accounts.eGSoftwareSubscriptions")}
                />
              </label>
            ) : null}
            <label className={`field movement-note ${fieldErrors.account_id ? 'has-error' : ''}`}>
              <span className="field-label">{t("accounts.accountValueCodeOrName")}{' '}<em>*</em>
              </span>
              <input
                list="expense-account-options"
                value={accountValue}
                onChange={(e) => setAccountValue(e.target.value)}
                placeholder={t("accounts.eG5000OrRentExpense")}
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
              <label className="filter-check" title={t("accounts.administratorsMayPermitDuplicateMappings")}>
                <input
                  type="checkbox"
                  checked={allowDuplicate}
                  onChange={(e) => setAllowDuplicate(e.target.checked)}
                />{t("accounts.allowDuplicate")}{' '}</label>
            ) : null}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
              {saving ? t('accounts.saving') : t('accounts.save')}
            </button>
          </form>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>{t("accounts.savedExpenseMappings")}</h2>
            <p>{t("accounts.expenseTypesWithTheirMappedChartOf")}</p>
          </div>
          <Badge tone="blue">{data?.total ?? 0}{' '}{t("accounts.mappingS")}</Badge>
        </div>
        {loading && !data ? (
          <Spinner label={t("accounts.loadingExpenseAccountMappings")} />
        ) : !data?.rows?.length ? (
          <p className="panel-empty">{t("accounts.noExpenseAccountMappingsHaveBeenSaved")}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("accounts.expenseType")}</th>
                  <th>{t("accounts.accountCode")}</th>
                  <th>{t("accounts.accountName")}</th>
                  <th>{t("accounts.status")}</th>
                  <th>{t("accounts.created")}</th>
                  <th className="num">{t("accounts.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.expense_type}</strong>
                      {row.duplicate ? (
                        <div>
                          <Badge tone="amber">{t("accounts.duplicateAllowedByAdmin")}</Badge>
                        </div>
                      ) : null}
                    </td>
                    <td className="mono">{row.account_code || '-'}</td>
                    <td>{row.account_name}</td>
                    <td>
                      <Badge tone={row.active ? 'green' : 'gray'}>{row.active ? t('accounts.active') : t('accounts.archived')}</Badge>
                      {row.account_active ? null : (
                        <div>
                          <Badge tone="red">{t("accounts.accountArchived")}</Badge>
                        </div>
                      )}
                    </td>
                    <td>
                      {formatDateTime(row.created_at)}
                      <div className="muted small">{row.created_by_name || t('common.system')}</div>
                    </td>
                    <td className="num">
                      {canWrite ? (
                        <div className="header-buttons" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openEdit(row)}
                            title={t("accounts.editMapping")}
                          >
                            <Edit3 size={14} />{' '}{t("accounts.edit")}{' '}</button>
                          {row.active ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => archiveRow(row)}
                              title={t("accounts.archiveMapping")}
                            >
                              <Archive size={14} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => restoreRow(row)}
                              title={t("accounts.restoreMapping")}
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
          title={t('accounts.editMappingTitle', { type: editing.expense_type })}
          subtitle={t("accounts.changesAreValidatedAgainstTheChartOf")}
          onClose={() => setEditing(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>{t("accounts.cancel")}{' '}</button>
              <button type="submit" form="edit-mapping-form" className="btn btn-primary" disabled={editBusy}>
                {editBusy ? <Loader2 size={15} className="spin" /> : <Plus size={15} />}{' '}{t("accounts.saveChanges")}{' '}</button>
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
              <span className="field-label">{t("accounts.expenseType2")}</span>
              <input
                value={editForm.expense_type}
                onChange={(e) => setEditForm({ ...editForm, expense_type: e.target.value })}
              />
              {editFields.expense_type ? <span className="field-error">{editFields.expense_type}</span> : null}
            </label>
            <label className={`field ${editFields.account_id ? 'has-error' : ''}`}>
              <span className="field-label">{t("accounts.expenseAccount")}</span>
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
              />{t("accounts.active")}{' '}</label>
            {isAdmin ? (
              <label className="filter-check">
                <input
                  type="checkbox"
                  checked={editForm.allow_duplicate}
                  onChange={(e) => setEditForm({ ...editForm, allow_duplicate: e.target.checked })}
                />{t("accounts.allowDuplicateMapping")}{' '}</label>
            ) : null}
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
