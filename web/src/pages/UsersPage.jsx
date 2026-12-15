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

const ROLE_HELP = {
  admin: 'Full access, including user accounts, settings and backups.',
  manager: 'Maintains masters, stock, accounts and reports. No user administration.',
  operator: 'Everyday data entry with read access to most records.',
  stock: 'Stock audits and item quantities, with limited master access.',
};

export default function UsersPage() {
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
          <strong>Administrator access required</strong>
          <p>Only an administrator can manage user accounts.</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="User accounts"
        subtitle="Local users, roles and activation. Passwords are stored as salted scrypt hashes."
        actions={
          <Link to="/users/new" className="btn btn-primary">
            <UserPlus size={16} /> New user
          </Link>
        }
      />

      <div className="table-card">
        {loading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : error ? (
          <div className="error-panel">
            <AlertCircle size={20} />
            <div>
              <strong>Could not load users</strong>
              <p>{error.message}</p>
            </div>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={UserCircle2} title="No users" message="Create the first user account." />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th className="actions-col">Actions</th>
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
                          {row.id === user?.id ? <small className="muted">That is you</small> : null}
                        </div>
                      </div>
                    </td>
                    <td>{row.username}</td>
                    <td>
                      <Badge tone={row.role === 'admin' ? 'purple' : row.role === 'manager' ? 'blue' : 'gray'}>
                        {row.role}
                      </Badge>
                    </td>
                    <td>{row.active ? <Badge tone="green" dot>Active</Badge> : <Badge tone="gray">Inactive</Badge>}</td>
                    <td>{formatDateTime(row.created_at)}</td>
                    <td className="actions-col">
                      <Link to={`/users/${row.id}`} className="btn btn-secondary btn-sm">
                        Open
                      </Link>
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
    if (!isEdit && !values.username.trim()) nextErrors.username = 'Username is required.';
    if (!values.full_name.trim()) nextErrors.full_name = 'Full name is required.';
    if (!isEdit && !values.password) nextErrors.password = 'Password is required.';
    if (values.password && values.password !== values.confirm_password) {
      nextErrors.confirm_password = 'Passwords do not match.';
    }
    if (values.password && values.password.length < (settings.min_password_length || 8)) {
      nextErrors.password = `Use at least ${settings.min_password_length || 8} characters.`;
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
      notify(isEdit ? 'User updated.' : 'User created.');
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
        title={isEdit ? 'Edit user' : 'New user'}
        subtitle="Users sign in locally. Roles determine which modules and actions are available."
        backTo="/users"
        backLabel="Back to users"
        actions={
          <div className="header-buttons">
            <Link to="/users" className="btn btn-ghost">
              <ArrowLeft size={16} /> Cancel
            </Link>
            <button form="user-form" type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
              {saving ? 'Saving…' : 'Save user'}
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
        <h2>Account</h2>
        <div className="form-grid two">
          <label className={`field ${errors.username ? 'has-error' : ''}`}>
            <span className="field-label">Username <em>*</em></span>
            <input
              value={values.username}
              disabled={isEdit}
              onChange={(e) => setField('username', e.target.value)}
              placeholder="e.g. cashier1"
              autoComplete="off"
            />
            {isEdit ? <span className="hint">The username cannot be changed after creation.</span> : null}
            {errors.username ? <span className="field-error">{errors.username}</span> : null}
          </label>
          <label className={`field ${errors.full_name ? 'has-error' : ''}`}>
            <span className="field-label">Full name <em>*</em></span>
            <input
              value={values.full_name}
              onChange={(e) => setField('full_name', e.target.value)}
              placeholder="Displayed name"
            />
            {errors.full_name ? <span className="field-error">{errors.full_name}</span> : null}
          </label>
          <label className="field">
            <span className="field-label">Role <em>*</em></span>
            <select value={values.role} onChange={(e) => setField('role', e.target.value)}>
              {(roles || ['admin', 'manager', 'operator', 'stock']).map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
            <span className="hint">{ROLE_HELP[values.role] || ''}</span>
          </label>
          <div className="field">
            <span className="field-label">Status</span>
            <label className="switch-row">
              <input
                type="checkbox"
                checked={values.active}
                onChange={(e) => setField('active', e.target.checked)}
              />
              <span className="switch" aria-hidden="true" />
              <span className="switch-copy">{values.active ? 'Active — user may sign in' : 'Inactive — sign-in blocked'}</span>
            </label>
          </div>
        </div>

        <h2>{isEdit ? 'Reset password (optional)' : 'Password'}</h2>
        <div className="form-grid two">
          <label className={`field ${errors.password ? 'has-error' : ''}`}>
            <span className="field-label">
              {isEdit ? 'New password' : 'Password'} {!isEdit ? <em>*</em> : null}
            </span>
            <input
              type="password"
              value={values.password}
              onChange={(e) => setField('password', e.target.value)}
              placeholder={isEdit ? 'Leave blank to keep the current password' : 'At least 8 characters'}
              autoComplete="new-password"
            />
            {isEdit ? <span className="hint">Changing the password immediately ends other active sessions.</span> : null}
            {errors.password ? <span className="field-error">{errors.password}</span> : null}
          </label>
          <label className={`field ${errors.confirm_password ? 'has-error' : ''}`}>
            <span className="field-label">Confirm password {(!isEdit || values.password) ? <em>*</em> : null}</span>
            <input
              type="password"
              value={values.confirm_password}
              onChange={(e) => setField('confirm_password', e.target.value)}
              placeholder="Repeat the password"
              autoComplete="new-password"
            />
            {errors.confirm_password ? <span className="field-error">{errors.confirm_password}</span> : null}
          </label>
        </div>
      </form>
    </div>
  );
}
