import { useEffect, useMemo, useState } from 'react';
import { Settings2, Save, Loader2, AlertCircle, Database, Info } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { Spinner } from '../components/Loading.jsx';

export default function MiscSettingsPage() {
  const { has } = useAuth();
  const { refreshMeta } = useMeta();
  const { notify } = useToast();
  const [defs, setDefs] = useState([]);
  const [values, setValues] = useState({});
  const [location, setLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState(null);
  const canManage = has('settings.manage');

  useEffect(() => {
    let active = true;
    Promise.allSettled([api('/settings'), api('/settings/database-location')])
      .then(([settingsResult, locationResult]) => {
        if (!active) return;
        if (settingsResult.status === 'fulfilled') {
          setDefs(settingsResult.value.settings);
          const next = {};
          for (const def of settingsResult.value.settings) next[def.key] = def.value;
          setValues(next);
        } else {
          setGeneral(settingsResult.reason.message);
        }
        if (locationResult.status === 'fulfilled') setLocation(locationResult.value.location);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const groups = useMemo(() => {
    const map = [];
    for (const def of defs) {
      let group = map.find((g) => g.name === def.group);
      if (!group) {
        group = { name: def.group, defs: [] };
        map.push(group);
      }
      group.defs.push(def);
    }
    return map;
  }, [defs]);

  function setValue(key, value) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    if (saving || !canManage) return;
    setSaving(true);
    setErrors({});
    setGeneral(null);
    try {
      const data = await api('/settings', { method: 'PUT', body: values });
      setDefs(data.settings);
      const next = {};
      for (const def of data.settings) next[def.key] = def.value;
      setValues(next);
      notify('Settings saved.');
      refreshMeta();
    } catch (error) {
      if (error.fields) setErrors(error.fields);
      setGeneral(error.message);
      notify(error.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Spinner label="Loading settings…" />;

  return (
    <div className="form-page">
      <PageHeader
        eyebrow="Administration"
        title="Misc. settings"
        subtitle="Validation rules, locale, item labels, security policy and backup behaviour."
        actions={
          canManage ? (
            <button form="settings-form" type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
              {saving ? 'Saving…' : 'Save settings'}
            </button>
          ) : null
        }
      />

      {!canManage ? (
        <div className="alert alert-warning">
          <Info size={18} /> Your role can view settings but cannot change them.
        </div>
      ) : null}
      {general ? (
        <div className="alert alert-error">
          <AlertCircle size={18} /> {general}
        </div>
      ) : null}

      <form id="settings-form" onSubmit={submit} autoComplete="off">
        {groups.map((group) => (
          <section className="form-card" key={group.name}>
            <h2>
              <Settings2 size={17} /> {group.name}
            </h2>
            <div className="form-grid">
              {group.defs.map((def) => {
                const error = errors[def.key];
                if (def.type === 'boolean') {
                  return (
                    <div className={`field ${error ? 'has-error' : ''}`} key={def.key}>
                      <span className="field-label">{def.label}</span>
                      <label className="switch-row">
                        <input
                          type="checkbox"
                          checked={Boolean(values[def.key])}
                          disabled={!canManage || saving}
                          onChange={(e) => setValue(def.key, e.target.checked)}
                        />
                        <span className="switch" aria-hidden="true" />
                        <span className="switch-copy">{values[def.key] ? 'Enabled' : 'Disabled'}</span>
                      </label>
                      {def.effect ? <span className="hint">{def.effect}</span> : null}
                      {error ? <span className="field-error">{error}</span> : null}
                    </div>
                  );
                }
                return (
                  <label className={`field ${error ? 'has-error' : ''}`} key={def.key}>
                    <span className="field-label">{def.label}</span>
                    <input
                      type={def.type === 'number' ? 'number' : 'text'}
                      min={def.min}
                      max={def.max}
                      value={values[def.key] ?? ''}
                      disabled={!canManage || saving}
                      onChange={(e) => setValue(def.key, def.type === 'number' ? Number(e.target.value) : e.target.value)}
                    />
                    {def.effect ? <span className="hint">{def.effect}</span> : null}
                    {error ? <span className="field-error">{error}</span> : null}
                  </label>
                );
              })}
            </div>
          </section>
        ))}
      </form>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              <Database size={17} /> Local data store
            </h2>
            <p>The database, attachments and backups stay on this workstation.</p>
          </div>
        </div>
        <div className="detail-grid">
          <div>
            <span>Database file</span>
            <strong className="mono">{location || 'Resolved by the local service'}</strong>
          </div>
          <div>
            <span>Network</span>
            <strong>Offline-first · no external services</strong>
          </div>
        </div>
      </section>
    </div>
  );
}
