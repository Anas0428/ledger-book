import { useTranslation } from 'react-i18next';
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
import { useMetaT } from '../i18n/meta.js';

export default function BackupPage() {
  const { t } = useTranslation();
  const mt = useMetaT();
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
      notify(t('backup.backupCreated', { filename: result.filename, size: formatBytes(result.size) }));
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
      notify(t('backup.backupRestored'));
      window.dispatchEvent(new CustomEvent('lb:unauthorized'));
      navigate('/login', { replace: true });
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  if (loading && !data) return <Spinner label={t("backup.loadingBackups")} />;
  if (error && !data) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} />
        <div>
          <strong>{t("backup.couldNotLoadBackups")}</strong>
          <p>{error.message}</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={t("backup.system")}
        title={t("backup.backupAndRestore")}
        subtitle={t("backup.verifiedZipBackupsIncludeTheDatabaseAnd")}
        actions={
          has('backup.create') ? (
            <button type="button" className="btn btn-primary" onClick={create} disabled={creating}>
              {creating ? <Loader2 size={16} className="spin" /> : <DatabaseBackup size={16} />}
              {creating ? t('backup.creatingBackup') : t('backup.createBackupNow')}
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
            <span>{t("backup.backupDestination")}</span>
            <strong className="mono">{data.directory}</strong>
          </div>
        </div>
        <div className="backup-card">
          <span className="backup-icon tone-blue">
            <DatabaseBackup size={20} />
          </span>
          <div>
            <span>{t("backup.availableBackups")}</span>
            <strong>{data.backups.length}</strong>
          </div>
        </div>
        <div className="backup-card">
          <span className="backup-icon tone-purple">
            <Clock size={20} />
          </span>
          <div>
            <span>{t("backup.latestBackup")}</span>
            <strong>{data.backups[0] ? formatDateTime(data.backups[0].created_at) : t('backup.noneYet')}</strong>
          </div>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>{t("backup.backupFiles")}</h2>
            <p>{t("backup.createAManualBackupBeforeRestoringOr")}</p>
          </div>
          <Badge tone="gray">
            <FolderOpen size={13} /> {data.directory}
          </Badge>
        </div>
        {data.backups.length === 0 ? (
          <EmptyState
            icon={DatabaseBackup}
            title={t("backup.noBackupsYet")}
            message={t("backup.createABackupToProtectTheLocal")}
            action={
              has('backup.create') ? (
                <button type="button" className="btn btn-primary" onClick={create} disabled={creating}>
                  <Plus size={16} />{' '}{t("backup.createBackup")}{' '}</button>
              ) : null
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("backup.file")}</th>
                  <th>{t("backup.type")}</th>
                  <th className="num">{t("backup.size")}</th>
                  <th>{t("backup.created")}</th>
                  <th className="actions-col">{t("backup.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {data.backups.map((backup) => (
                  <tr key={backup.filename}>
                    <td className="mono">{backup.filename}</td>
                    <td>
                      <Badge tone={backup.type === 'safety' ? 'amber' : 'blue'}>{mt(backup.type)}</Badge>
                    </td>
                    <td className="num">{formatBytes(backup.size_bytes)}</td>
                    <td>{formatDateTime(backup.created_at)}</td>
                    <td className="actions-col">
                      {has('backup.restore') ? (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRestoring(backup)}>
                          <RotateCcw size={14} />{' '}{t("backup.restore")}{' '}</button>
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
            <h2>{t("backup.backupLog")}</h2>
            <p>{t("backup.successAndFailureHistoryRecordedByThe")}</p>
          </div>
        </div>
        {!data.logs?.length ? (
          <p className="panel-empty">{t("backup.noBackupActivityRecorded")}</p>
        ) : (
          <div className="table-scroll compact-scroll">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>{t("backup.when")}</th>
                  <th>{t("backup.file")}</th>
                  <th>{t("backup.status")}</th>
                  <th>{t("backup.message")}</th>
                </tr>
              </thead>
              <tbody>
                {data.logs.map((log) => (
                  <tr key={log.id}>
                    <td>{formatDateTime(log.created_at)}</td>
                    <td className="mono">{log.filename}</td>
                    <td>
                      <Badge tone={log.status === 'success' ? 'green' : 'red'}>{mt(log.status)}</Badge>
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
          <strong>{t("backup.restoreRequirements")}</strong>
          <p>{t("backup.restoringValidatesTheZipChecksDatabaseIntegrity")}{' '}</p>
        </div>
      </div>

      {restoring ? (
        <RestoreModal backup={restoring} onClose={() => setRestoring(null)} onConfirm={() => restore(restoring.filename)} />
      ) : null}
    </div>
  );
}

function RestoreModal({ backup, onClose, onConfirm }) {
  const { t } = useTranslation();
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
      title={t("backup.restoreBackup")}
      subtitle={t("backup.thisReplacesTheCurrentDatabaseAndAttachments")}
      danger
      size="lg"
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>{t("backup.cancel")}{' '}</button>
          <button type="button" className="btn btn-danger" onClick={go} disabled={!confirmed || busy}>
            {busy ? <Loader2 size={16} className="spin" /> : <RotateCcw size={16} />}
            {busy ? t('backup.restoring') : t('backup.restoreThisBackup')}
          </button>
        </>
      }
    >
      <div className="alert alert-warning">
        <AlertTriangle size={18} />
        <div>
          <strong>{t("backup.allCurrentDataWillBeReplaced")}</strong>
          <p>{t("backup.aSafetyBackupIsCreatedAutomaticallyBefore")}{' '}</p>
        </div>
      </div>
      <div className="detail-grid">
        <div>
          <span>{t("backup.backupFile")}</span>
          <strong className="mono">{backup.filename}</strong>
        </div>
        <div>
          <span>{t("backup.created")}</span>
          <strong>{formatDateTime(backup.created_at)}</strong>
        </div>
        <div>
          <span>{t("backup.size")}</span>
          <strong>{formatBytes(backup.size_bytes)}</strong>
        </div>
      </div>
      <label className="field">
        <span className="field-label">{t("backup.typeTheFileNameToConfirm")}{' '}<em>*</em>
        </span>
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={backup.filename}
          autoComplete="off"
        />
        <span className="hint">{t("backup.thisExtraStepPreventsAnAccidentalRestore")}</span>
      </label>
      <div className="alert alert-success">
        <CheckCircle2 size={17} />{' '}{t("backup.theRestoreIsTransactionalValidationFailuresLeave")}{' '}</div>
    </Modal>
  );
}
