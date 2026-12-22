import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, ShieldCheck, Loader2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import PageHeader from '../components/PageHeader.jsx';

export default function ChangePasswordPage() {
  const { t } = useTranslation();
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
    if (!values.current_password) next.current_password = t('auth.enterCurrentPassword');
    if (!values.new_password) next.new_password = t('auth.enterNewPassword');
    if (values.new_password.length < (settings.min_password_length || 8)) {
      next.new_password = t('auth.minCharacters', { count: settings.min_password_length || 8 });
    }
    if (values.new_password !== values.confirm_password) next.confirm_password = t('auth.passwordsDoNotMatch');
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    setSaving(true);
    setGeneral(null);
    try {
      await api('/auth/change-password', { method: 'POST', body: values });
      notify(t('auth.passwordChangedSignInAgain'));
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
        eyebrow={t("auth.myAccount")}
        title={t("auth.changePassword")}
        subtitle={t("auth.chooseANewLocalPasswordYouWill")}
      />

      <div className="alert alert-info">
        <ShieldCheck size={18} />
        <div>
          <strong>{t("auth.passwordPolicy")}</strong>
          <p>{t("auth.useAtLeast")}{' '}{settings.min_password_length || 8}{' '}{t("auth.charactersAllActiveSessionsEndWhenThe")}{' '}</p>
        </div>
      </div>

      {general ? (
        <div className="alert alert-error">
          <AlertCircle size={18} /> {general}
        </div>
      ) : null}

      <form className="form-card" onSubmit={submit} autoComplete="off">
        <h2>
          <KeyRound size={17} />{' '}{t("auth.password")}{' '}</h2>
        <div className="form-grid">
          <label className={`field field-full ${errors.current_password ? 'has-error' : ''}`}>
            <span className="field-label">{t("auth.currentPassword")}{' '}<em>*</em></span>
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
            <span className="field-label">{t("auth.newPassword")}{' '}<em>*</em></span>
            <input
              type={show ? 'text' : 'password'}
              value={values.new_password}
              onChange={(e) => setField('new_password', e.target.value)}
              autoComplete="new-password"
            />
            {errors.new_password ? <span className="field-error">{errors.new_password}</span> : null}
          </label>
          <label className={`field ${errors.confirm_password ? 'has-error' : ''}`}>
            <span className="field-label">{t("auth.confirmNewPassword")}{' '}<em>*</em></span>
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
            <span>{show ? <EyeOff size={14} /> : <Eye size={14} />}{' '}{t("auth.showPasswords")}</span>
          </label>
        </div>
        <div className="form-actions">
          <span className="hint">{t("auth.yourCurrentPasswordIsRequiredToConfirm")}</span>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />}
            {saving ? t('auth.changing') : t('auth.changePassword')}
          </button>
        </div>
      </form>
    </div>
  );
}
