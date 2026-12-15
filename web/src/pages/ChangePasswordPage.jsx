import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, ShieldCheck, Loader2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import PageHeader from '../components/PageHeader.jsx';

export default function ChangePasswordPage() {
  const { logout } = useAuth();
  const { settings } = useMeta();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [values, setValues] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState(null);
  const [saving, setSaving] = useState(false);
  const [show, setShow] = useState(false);

  function setField(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const next = {};
    if (!values.current_password) next.current_password = 'Enter your current password.';
    if (!values.new_password) next.new_password = 'Enter a new password.';
    if (values.new_password.length < (settings.min_password_length || 8)) {
      next.new_password = `Use at least ${settings.min_password_length || 8} characters.`;
    }
    if (values.new_password !== values.confirm_password) next.confirm_password = 'Passwords do not match.';
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    setSaving(true);
    setGeneral(null);
    try {
      await api('/auth/change-password', { method: 'POST', body: values });
      notify('Password changed. Please sign in again.');
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      if (error.fields) setErrors(error.fields);
      setGeneral(error.message);
      notify(error.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="form-page form-narrow">
      <PageHeader
        eyebrow="My account"
        title="Change password"
        subtitle="Choose a new local password. You will be signed out after the change."
      />

      <div className="alert alert-info">
        <ShieldCheck size={18} />
        <div>
          <strong>Password policy</strong>
          <p>
            Use at least {settings.min_password_length || 8} characters. All active sessions end when the password
            changes.
          </p>
        </div>
      </div>

      {general ? (
        <div className="alert alert-error">
          <AlertCircle size={18} /> {general}
        </div>
      ) : null}

      <form className="form-card" onSubmit={submit} autoComplete="off">
        <h2>
          <KeyRound size={17} /> Password
        </h2>
        <div className="form-grid">
          <label className={`field field-full ${errors.current_password ? 'has-error' : ''}`}>
            <span className="field-label">Current password <em>*</em></span>
            <input
              type={show ? 'text' : 'password'}
              value={values.current_password}
              onChange={(e) => setField('current_password', e.target.value)}
              autoComplete="current-password"
              autoFocus
            />
            {errors.current_password ? <span className="field-error">{errors.current_password}</span> : null}
          </label>
          <label className={`field ${errors.new_password ? 'has-error' : ''}`}>
            <span className="field-label">New password <em>*</em></span>
            <input
              type={show ? 'text' : 'password'}
              value={values.new_password}
              onChange={(e) => setField('new_password', e.target.value)}
              autoComplete="new-password"
            />
            {errors.new_password ? <span className="field-error">{errors.new_password}</span> : null}
          </label>
          <label className={`field ${errors.confirm_password ? 'has-error' : ''}`}>
            <span className="field-label">Confirm new password <em>*</em></span>
            <input
              type={show ? 'text' : 'password'}
              value={values.confirm_password}
              onChange={(e) => setField('confirm_password', e.target.value)}
              autoComplete="new-password"
            />
            {errors.confirm_password ? <span className="field-error">{errors.confirm_password}</span> : null}
          </label>
          <label className="checkbox-row field-full">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
            <span>{show ? <EyeOff size={14} /> : <Eye size={14} />} Show passwords</span>
          </label>
        </div>
        <div className="form-actions">
          <span className="hint">Your current password is required to confirm this change.</span>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />}
            {saving ? 'Changing…' : 'Change password'}
          </button>
        </div>
      </form>
    </div>
  );
}
