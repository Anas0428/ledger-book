import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { BookOpen, Database, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';

const STAGES = [
  { at: 0, titleKey: 'common.connectingToYourWorkspace', detailKey: 'common.establishingSecureSession' },
  {
    at: 2500,
    titleKey: 'common.wakingDatabase',
    detailKey: 'common.wakingDatabaseDetail',
  },
  {
    at: 10_000,
    titleKey: 'common.stillGettingThingsReady',
    detailKey: 'common.stillGettingThingsReadyDetail',
  },
  {
    at: 25_000,
    titleKey: 'common.finishingHandshake',
    detailKey: 'common.finishingHandshakeDetail',
  },
];

function formatElapsed(ms) {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
}

export default function BootScreen({ slow = false, error = null, onRetry }) {
  const { t } = useTranslation();
  const [elapsed, setElapsed] = useState(0);
  const failed = Boolean(error);

  useEffect(() => {
    const started = Date.now();
    setElapsed(0);
    if (failed) return undefined;
    const timer = setInterval(() => setElapsed(Date.now() - started), 250);
    return () => clearInterval(timer);
  }, [failed]);

  const stage = [...STAGES].reverse().find((item) => elapsed >= item.at) || STAGES[0];
  const stageIndex = STAGES.indexOf(stage);
  const activeStep = failed ? -1 : Math.min(STAGES.length - 1, Math.max(stageIndex, slow ? 1 : 0));

  return (
    <div className={`boot-screen ${failed ? 'is-failed' : ''}`}>
      <div className="boot-ambient" aria-hidden="true">
        <span className="boot-blob boot-blob-a" />
        <span className="boot-blob boot-blob-b" />
        <span className="boot-grid" />
      </div>

      <div className="boot-card" role={failed ? 'alert' : 'status'} aria-live="polite">
        <div className="boot-brand-row">
          <div className="boot-mark" aria-hidden="true">
            <BookOpen size={23} />
            <span className="boot-mark-orb" />
          </div>
          <div className="boot-brand-copy">
            <strong>{t("common.gtex")}</strong>
            <span>{t("common.localBusinessManager")}</span>
          </div>
          <span className={`boot-pill ${failed ? 'is-failed' : ''}`}>
            <span className="boot-pill-dot" aria-hidden="true" />
            {failed ? t("common.connectionPaused") : t("common.startingUp")}
          </span>
        </div>

        {failed ? (
          <>
            <div className="boot-visual is-failed" aria-hidden="true">
              <div className="boot-orb">
                <Database size={28} />
                <span className="boot-ring ring-a" />
                <span className="boot-ring ring-b" />
              </div>
            </div>
            <div className="boot-copy">
              <span className="boot-eyebrow">
                <Database size={14} aria-hidden="true" />{' '}{t("common.databaseStillWaking")}{' '}</span>
              <h1>{t("common.theDatabaseIsTakingLongerThanExpected")}</h1>
              <p>{t("common.gtexHasNotReceivedAResponseYet")}{' '}</p>
              {error?.message ? <p className="boot-error-detail">{error.message}</p> : null}
            </div>
            <div className="boot-actions">
              <button type="button" className="btn btn-primary" onClick={onRetry}>
                <RefreshCw size={16} aria-hidden="true" />{' '}{t("common.retryConnection")}{' '}</button>
            </div>
          </>
        ) : (
          <>
            <div className="boot-visual" aria-hidden="true">
              <div className="boot-orb">
                <Database size={28} />
                <span className="boot-ring ring-a" />
                <span className="boot-ring ring-b" />
              </div>
            </div>
            <div className="boot-copy">
              <span className="boot-eyebrow">
                <Sparkles size={14} aria-hidden="true" />{' '}{t("common.preparingGtex")}{' '}</span>
              <h1>{t(stage.titleKey)}</h1>
              <p>{t(stage.detailKey)}</p>
            </div>

            <div className="boot-progress" aria-hidden="true">
              <span />
            </div>

            <div className="boot-steps" aria-hidden="true">
              <span className={activeStep >= 1 ? 'is-done' : 'is-active'}>
                <ShieldCheck size={14} />{' '}{t("common.secureSession")}{' '}</span>
              <span className={activeStep >= 2 ? 'is-done' : activeStep === 1 ? 'is-active' : ''}>
                <Database size={14} />{' '}{t("common.database")}{' '}</span>
              <span className={activeStep >= 3 ? 'is-done' : activeStep === 2 ? 'is-active' : ''}>
                <Sparkles size={14} />{' '}{t("common.workspace")}{' '}</span>
            </div>

            <div className="boot-foot" aria-hidden="true">
              <span>{t("common.elapsed")}{' '}{formatElapsed(elapsed)}</span>
              <span>{t("common.firstLoadAfterIdleCanTakeA")}</span>
            </div>
            <span className="sr-only">
              {t(stage.titleKey)}. {t(stage.detailKey)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
