import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DatabaseBackup,
  Plus,
  Loader2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  FolderOpen,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatBytes, formatDateTime } from '../utils.js';
import PageHeader from '../components/PageHeader.jsx';
import Badge from '../components/Badge.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Modal from '../components/Modal.jsx';
import { Spinner } from '../components/Loading.jsx';

export default function BackupPage() {
  const { user, has } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  const [restoring, setRestoring] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api('/backup')
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [reload]);

  async function create() {
    if (creating) return;
    setCreating(true);
    try {
      const result = await api('/backup', { method: 'POST' });
      notify(`Backup created: ${result.filename} (${formatBytes(result.size)}).`);
      setReload((n) => n + 1);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setCreating(false);
    }
  }

  async function restore(filename) {
    try {
      const result = await api('/backup/restore', { method: 'POST', body: { filename } });
      setRestoring(null);
      notify(result.message || 'Backup restored.');
      window.dispatchEvent(new CustomEvent('lb:unauthorized'));
      navigate('/login', { replace: true });
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  if (loading && !data) return <Spinner label="Loading backups…" />;
  if (error && !data) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} />
        <div>
          <strong>Could not load backups</strong>
          <p>{error.message}</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="System"
        title="Backup & restore"
        subtitle="Verified ZIP backups include the database and attachments. Restoring creates a safety backup first."
        actions={
          has('backup.create') ? (
            <button type="button" className="btn btn-primary" onClick={create} disabled={creating}>
              {creating ? <Loader2 size={16} className="spin" /> : <DatabaseBackup size={16} />}
              {creating ? 'Creating backup…' : 'Create backup now'}
            </button>
          ) : null
        }
      />

      <div className="backup-summary">
        <div className="backup-card">
          <span className="backup-icon tone-green">
            <ShieldCheck size={20} />
          </span>
          <div>
            <span>Backup destination</span>
            <strong className="mono">{data.directory}</strong>
          </div>
        </div>
        <div className="backup-card">
          <span className="backup-icon tone-blue">
            <DatabaseBackup size={20} />
          </span>
          <div>
            <span>Available backups</span>
            <strong>{data.backups.length}</strong>
          </div>
        </div>
        <div className="backup-card">
          <span className="backup-icon tone-purple">
            <Clock size={20} />
          </span>
          <div>
            <span>Latest backup</span>
            <strong>{data.backups[0] ? formatDateTime(data.backups[0].created_at) : 'None yet'}</strong>
          </div>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Backup files</h2>
            <p>Create a manual backup before restoring or moving the workstation.</p>
          </div>
          <Badge tone="gray">
            <FolderOpen size={13} /> {data.directory}
          </Badge>
        </div>
        {data.backups.length === 0 ? (
          <EmptyState
            icon={DatabaseBackup}
            title="No backups yet"
            message="Create a backup to protect the local database and attachments."
            action={
              has('backup.create') ? (
                <button type="button" className="btn btn-primary" onClick={create} disabled={creating}>
                  <Plus size={16} /> Create backup
                </button>
              ) : null
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Type</th>
                  <th className="num">Size</th>
                  <th>Created</th>
                  <th className="actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.backups.map((backup) => (
                  <tr key={backup.filename}>
                    <td className="mono">{backup.filename}</td>
                    <td>
                      <Badge tone={backup.type === 'safety' ? 'amber' : 'blue'}>{backup.type}</Badge>
                    </td>
                    <td className="num">{formatBytes(backup.size_bytes)}</td>
                    <td>{formatDateTime(backup.created_at)}</td>
                    <td className="actions-col">
                      {has('backup.restore') ? (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRestoring(backup)}>
                          <RotateCcw size={14} /> Restore
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Backup log</h2>
            <p>Success and failure history recorded by the application.</p>
          </div>
        </div>
        {!data.logs?.length ? (
          <p className="panel-empty">No backup activity recorded.</p>
        ) : (
          <div className="table-scroll compact-scroll">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>When</th>
                  <th>File</th>
                  <th>Status</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                {data.logs.map((log) => (
                  <tr key={log.id}>
                    <td>{formatDateTime(log.created_at)}</td>
                    <td className="mono">{log.filename}</td>
                    <td>
                      <Badge tone={log.status === 'success' ? 'green' : 'red'}>{log.status}</Badge>
                    </td>
                    <td>{log.message || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="alert alert-info">
        <AlertTriangle size={18} />
        <div>
          <strong>Restore requirements</strong>
          <p>
            Restoring validates the ZIP, checks database integrity, creates a safety backup of the current state and
            signs out all users. Sign in again with an account from the restored database.
          </p>
        </div>
      </div>

      {restoring ? (
        <RestoreModal backup={restoring} onClose={() => setRestoring(null)} onConfirm={() => restore(restoring.filename)} />
      ) : null}
    </div>
  );
}

function RestoreModal({ backup, onClose, onConfirm }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const confirmed = typed.trim() === backup.filename;

  async function go() {
    if (!confirmed) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Restore backup"
      subtitle="This replaces the current database and attachments."
      danger
      size="lg"
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" onClick={go} disabled={!confirmed || busy}>
            {busy ? <Loader2 size={16} className="spin" /> : <RotateCcw size={16} />}
            {busy ? 'Restoring…' : 'Restore this backup'}
          </button>
        </>
      }
    >
      <div className="alert alert-warning">
        <AlertTriangle size={18} />
        <div>
          <strong>All current data will be replaced.</strong>
          <p>
            A safety backup is created automatically before the restore. Sessions are cleared, so everyone will need to
            sign in again.
          </p>
        </div>
      </div>
      <div className="detail-grid">
        <div>
          <span>Backup file</span>
          <strong className="mono">{backup.filename}</strong>
        </div>
        <div>
          <span>Created</span>
          <strong>{formatDateTime(backup.created_at)}</strong>
        </div>
        <div>
          <span>Size</span>
          <strong>{formatBytes(backup.size_bytes)}</strong>
        </div>
      </div>
      <label className="field">
        <span className="field-label">
          Type the file name to confirm <em>*</em>
        </span>
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={backup.filename}
          autoComplete="off"
        />
        <span className="hint">This extra step prevents an accidental restore.</span>
      </label>
      <div className="alert alert-success">
        <CheckCircle2 size={17} /> The restore is transactional: validation failures leave the current database
        untouched.
      </div>
    </Modal>
  );
}
