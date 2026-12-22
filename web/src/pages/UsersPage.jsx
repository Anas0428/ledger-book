import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { UserPlus, Save, ArrowLeft, Loader2, AlertCircle, ShieldCheck, UserCircle2 } from 'lucide-react';
import { api } from '../api.js';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Badge from '../components/Badge.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { TableSkeleton } from '../components/Loading.jsx';
import { formatDateTime, initials } from '../utils.js';

const ROLE_HELP_KEYS = {
  admin: 'users.roleHelpAdmin',
  manager: 'users.roleHelpManager',
  operator: 'users.roleHelpOperator',
  stock: 'users.roleHelpStock',
};

const ROLE_LABEL_KEYS = {
  admin: 'users.roleAdmin',
  manager: 'users.roleManager',
  operator: 'users.roleOperator',
  stock: 'users.roleStock',
};

export default function UsersPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    api('/users')
      .then((data) => active && setRows(data.rows))
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  if (user?.role !== 'admin') {
    return (
      <div className="error-panel">
        <ShieldCheck size={22} />
        <div>
          <strong>{t("users.administratorAccessRequired")}</strong>
          <p>{t("users.onlyAnAdministratorCanManageUserAccounts")}</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={t("users.administration")}
        title={t("users.userAccounts")}
        subtitle={t("users.localUsersRolesAndActivationPasswordsAre")}
        actions={
          <Link to="/users/new" className="btn btn-primary">
            <UserPlus size={16} />{' '}{t("users.newUser")}{' '}</Link>
        }
      />

      <div className="table-card">
        {loading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : error ? (
          <div className="error-panel">
            <AlertCircle size={20} />
            <div>
              <strong>{t("users.couldNotLoadUsers")}</strong>
              <p>{error.message}</p>
            </div>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={UserCircle2} title={t("users.noUsers")} message={t("users.createTheFirstUserAccount")} />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("users.user")}</th>
                  <th>{t("users.username")}</th>
                  <th>{t("users.role")}</th>
                  <th>{t("users.status")}</th>
                  <th>{t("users.created")}</th>
                  <th className="actions-col">{t("users.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="clickable-row">
                    <td>
                      <div className="user-cell">
                        <span className="avatar avatar-sm">{initials(row.full_name)}</span>
                        <div>
                          <strong>{row.full_name}</strong>
                          {row.id === user?.id ? <small className="muted">{t("users.thatIsYou")}</small> : null}
                        </div>
                      </div>
                    </td>
                    <td>{row.username}</td>
                    <td>
                      <Badge tone={row.role === 'admin' ? 'purple' : row.role === 'manager' ? 'blue' : 'gray'}>
                        {ROLE_LABEL_KEYS[row.role] ? t(ROLE_LABEL_KEYS[row.role]) : row.role}
                      </Badge>
                    </td>
                    <td>{row.active ? <Badge tone="green" dot>{t("users.active")}</Badge> : <Badge tone="gray">{t("users.inactive")}</Badge>}</td>
                    <td>{formatDateTime(row.created_at)}</td>
                    <td className="actions-col">
                      <Link to={`/users/${row.id}`} className="btn btn-secondary btn-sm">{t("users.open")}{' '}</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function UserFormPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { roles, settings } = useMeta();
  const { notify } = useToast();
  const [values, setValues] = useState({
    username: '',
    full_name: '',
    role: 'operator',
    active: true,
    password: '',
    confirm_password: '',
  });
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState(null);

  useEffect(() => {
    if (!isEdit) return undefined;
    let active = true;
    api(`/users/${id}`)
      .then((data) => {
        if (!active) return;
        setValues({
          username: data.username,
          full_name: data.full_name,
          role: data.role,
          active: data.active,
          password: '',
          confirm_password: '',
        });
      })
      .catch((err) => active && setGeneral(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [id, isEdit]);

  function setField(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const nextErrors = {};
    if (!isEdit && !values.username.trim()) nextErrors.username = t('users.usernameRequired');
    if (!values.full_name.trim()) nextErrors.full_name = t('users.fullNameRequired');
    if (!isEdit && !values.password) nextErrors.password = t('users.passwordRequired');
    if (values.password && values.password !== values.confirm_password) {
      nextErrors.confirm_password = t('users.passwordsDoNotMatch');
    }
    if (values.password && values.password.length < (settings.min_password_length || 8)) {
      nextErrors.password = t('users.passwordMin', { count: settings.min_password_length || 8 });
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    setGeneral(null);
    try {
      const payload = {
        full_name: values.full_name.trim(),
        role: values.role,
        active: values.active,
      };
      if (!isEdit) payload.username = values.username.trim();
      if (values.password) payload.password = values.password;
      const saved = isEdit
        ? await api(`/users/${id}`, { method: 'PUT', body: payload })
        : await api('/users', { method: 'POST', body: payload });
      notify(isEdit ? t('users.userUpdated') : t('users.userCreated'));
      navigate(`/users/${saved.id}`, { replace: true });
    } catch (error) {
      if (error.fields) setErrors(error.fields);
      setGeneral(error.message);
      notify(error.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <TableSkeleton rows={4} cols={2} />;

  return (
    <div className="form-page">
      <PageHeader
        title={isEdit ? t('users.editUser') : t('users.newUserTitle')}
        subtitle={t("users.usersSignInLocallyRolesDetermineWhich")}
        backTo="/users"
        backLabel={t('users.backToUsers')}
        actions={
          <div className="header-buttons">
            <Link to="/users" className="btn btn-ghost">
              <ArrowLeft size={16} className="rtl-flip" />{' '}{t("users.cancel")}{' '}</Link>
            <button form="user-form" type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
              {saving ? t('users.saving') : t('users.saveUser')}
            </button>
          </div>
        }
      />

      {general ? (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={18} />
          <span>{general}</span>
        </div>
      ) : null}

      <form id="user-form" className="form-card" onSubmit={submit} autoComplete="off">
        <h2>{t("users.account")}</h2>
        <div className="form-grid two">
          <label className={`field ${errors.username ? 'has-error' : ''}`}>
            <span className="field-label">{t("users.username")}{' '}<em>*</em></span>
            <input
              value={values.username}
              disabled={isEdit}
              onChange={(e) => setField('username', e.target.value)}
              placeholder={t("users.eGCashier1")}
              autoComplete="off"
            />
            {isEdit ? <span className="hint">{t("users.theUsernameCannotBeChangedAfterCreation")}</span> : null}
            {errors.username ? <span className="field-error">{errors.username}</span> : null}
          </label>
          <label className={`field ${errors.full_name ? 'has-error' : ''}`}>
            <span className="field-label">{t("users.fullName")}{' '}<em>*</em></span>
            <input
              value={values.full_name}
              onChange={(e) => setField('full_name', e.target.value)}
              placeholder={t("users.displayedName")}
            />
            {errors.full_name ? <span className="field-error">{errors.full_name}</span> : null}
          </label>
          <label className="field">
            <span className="field-label">{t("users.role")}{' '}<em>*</em></span>
            <select value={values.role} onChange={(e) => setField('role', e.target.value)}>
              {(roles || ['admin', 'manager', 'operator', 'stock']).map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABEL_KEYS[role] ? t(ROLE_LABEL_KEYS[role]) : role}
                </option>
              ))}
            </select>
            <span className="hint">{ROLE_HELP_KEYS[values.role] ? t(ROLE_HELP_KEYS[values.role]) : ''}</span>
          </label>
          <div className="field">
            <span className="field-label">{t("users.status")}</span>
            <label className="switch-row">
              <input
                type="checkbox"
                checked={values.active}
                onChange={(e) => setField('active', e.target.checked)}
              />
              <span className="switch" aria-hidden="true" />
              <span className="switch-copy">{values.active ? t('users.activeMaySignIn') : t('users.inactiveSignInBlocked')}</span>
            </label>
          </div>
        </div>

        <h2>{isEdit ? t('users.resetPasswordOptional') : t('users.password')}</h2>
        <div className="form-grid two">
          <label className={`field ${errors.password ? 'has-error' : ''}`}>
            <span className="field-label">
              {isEdit ? t('users.newPassword') : t('users.password')} {!isEdit ? <em>*</em> : null}
            </span>
            <input
              type="password"
              value={values.password}
              onChange={(e) => setField('password', e.target.value)}
              placeholder={isEdit ? t('users.leaveBlankToKeepPassword') : t('users.atLeast8Characters')}
              autoComplete="new-password"
            />
            {isEdit ? <span className="hint">{t("users.changingThePasswordImmediatelyEndsOtherActive")}</span> : null}
            {errors.password ? <span className="field-error">{errors.password}</span> : null}
          </label>
          <label className={`field ${errors.confirm_password ? 'has-error' : ''}`}>
            <span className="field-label">{t("users.confirmPassword")}{' '}{(!isEdit || values.password) ? <em>*</em> : null}</span>
            <input
              type="password"
              value={values.confirm_password}
              onChange={(e) => setField('confirm_password', e.target.value)}
              placeholder={t("users.repeatThePassword")}
              autoComplete="new-password"
            />
            {errors.confirm_password ? <span className="field-error">{errors.confirm_password}</span> : null}
          </label>
        </div>
      </form>
    </div>
  );
}
