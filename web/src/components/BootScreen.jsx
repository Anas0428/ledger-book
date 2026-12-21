import { useEffect, useState } from 'react';
import { BookOpen, Database, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';

const STAGES = [
  { at: 0, title: 'Connecting to your workspace', detail: 'Establishing a secure session with GTEX.' },
  {
    at: 2500,
    title: 'Waking the database',
    detail: 'The database is starting up. First load after a quiet period can take a moment.',
  },
  {
    at: 10_000,
    title: 'Still getting things ready',
    detail: 'Larger ledgers can take a little longer to wake. We will open your workspace automatically.',
  },
  {
    at: 25_000,
    title: 'Finishing the handshake',
    detail: 'Almost there — loading your company profile, settings and permissions.',
  },
];

function formatElapsed(ms) {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
}

export default function BootScreen({ slow = false, error = null, onRetry }) {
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
            <strong>GTEX</strong>
            <span>Local business manager</span>
          </div>
          <span className={`boot-pill ${failed ? 'is-failed' : ''}`}>
            <span className="boot-pill-dot" aria-hidden="true" />
            {failed ? 'Connection paused' : 'Starting up'}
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
                <Database size={14} aria-hidden="true" /> Database still waking
              </span>
              <h1>The database is taking longer than expected</h1>
              <p>
                GTEX has not received a response yet. Nothing is lost — the database may still be
                starting up in the background. Try again and we will keep waiting for it.
              </p>
              {error?.message ? <p className="boot-error-detail">{error.message}</p> : null}
            </div>
            <div className="boot-actions">
              <button type="button" className="btn btn-primary" onClick={onRetry}>
                <RefreshCw size={16} aria-hidden="true" /> Retry connection
              </button>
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
                <Sparkles size={14} aria-hidden="true" /> Preparing GTEX
              </span>
              <h1>{stage.title}</h1>
              <p>{stage.detail}</p>
            </div>

            <div className="boot-progress" aria-hidden="true">
              <span />
            </div>

            <div className="boot-steps" aria-hidden="true">
              <span className={activeStep >= 1 ? 'is-done' : 'is-active'}>
                <ShieldCheck size={14} /> Secure session
              </span>
              <span className={activeStep >= 2 ? 'is-done' : activeStep === 1 ? 'is-active' : ''}>
                <Database size={14} /> Database
              </span>
              <span className={activeStep >= 3 ? 'is-done' : activeStep === 2 ? 'is-active' : ''}>
                <Sparkles size={14} /> Workspace
              </span>
            </div>

            <div className="boot-foot" aria-hidden="true">
              <span>Elapsed {formatElapsed(elapsed)}</span>
              <span>First load after idle can take a little longer — no need to refresh.</span>
            </div>
            <span className="sr-only">
              {stage.title}. {stage.detail}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
