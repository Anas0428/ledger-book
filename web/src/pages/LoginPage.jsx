import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Eye, EyeOff, Lock, ShieldCheck, WifiOff, Database, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import BootScreen from '../components/BootScreen.jsx';

export default function LoginPage() {
  const { user, login, checking, bootError, bootSlow, retryBoot } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (user) navigate('/', { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return undefined;
    }
    const timer = setTimeout(() => setSlow(true), 1800);
    return () => clearTimeout(timer);
  }, [busy]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (checking || bootError) {
    return <BootScreen slow={bootSlow} error={bootError} onRetry={retryBoot} />;
  }

  return (
    <div className="login-shell">
      <div className="login-brand-panel">
        <div className="login-brand">
          <div className="brand-mark large">
            <BookOpen size={28} />
          </div>
          <span>GTEX</span>
        </div>
        <div className="login-hero">
          <h1>Run the business from one reliable local ledger.</h1>
          <p>
            Customer, supplier, employee and item masters, stock audits, account movements and exports — all stored on
            this computer, all working without an internet connection.
          </p>
          <ul className="login-points">
            <li>
              <WifiOff size={18} /> Offline-first local data store
            </li>
            <li>
              <ShieldCheck size={18} /> Role-based access and audit history
            </li>
            <li>
              <Database size={18} /> Verified backups with restore
            </li>
          </ul>
        </div>
        <div className="login-foot">GTEX v1.0 · Local-first business management system</div>
      </div>

      <div className="login-form-panel">
        <form className="login-card" onSubmit={submit} autoComplete="off">
          <div className="login-card-head">
            <div className="login-icon">
              <Lock size={20} />
            </div>
            <div>
              <h2>Sign in</h2>
              <p>Use your local GTEX account.</p>
            </div>
          </div>

          {error ? (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={17} />
              <span>{error}</span>
            </div>
          ) : null}

          <label className="field">
            <span className="field-label">Username</span>
            <input
              autoFocus
              autoComplete="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
              required
            />
          </label>

          <label className="field">
            <span className="field-label">Password</span>
            <div className="password-wrap">
              <input
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                required
              />
              <button
                type="button"
                className="icon-btn password-toggle"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? 'Hide password' : 'Show password'}
              >
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </label>

          <button type="submit" className={`btn btn-primary btn-block save-btn ${busy ? 'is-busy' : ''}`} disabled={busy}>
            {busy ? <Loader2 size={17} className="spin" aria-hidden="true" /> : <Lock size={17} aria-hidden="true" />}
            {busy ? (slow ? 'Waking database…' : 'Signing in…') : 'Sign in'}
            {busy ? <span className="save-progress" aria-hidden="true" /> : null}
          </button>

          {busy && slow ? (
            <div className="login-wake" role="status" aria-live="polite">
              <span className="wake-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span>
                <strong>Waking the database…</strong> signing you in automatically as soon as it is ready.
              </span>
            </div>
          ) : null}

          <div className="login-hint">
            <strong>First run</strong>
            <span>Sign in with the administrator account created during setup, then change the password from the user menu.</span>
          </div>
        </form>
        <div className="login-legal">
          Data remains on this workstation unless you create an export or backup.
        </div>
      </div>
    </div>
  );
}
