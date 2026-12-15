import { useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Save, Plus, Loader2 } from 'lucide-react';
import { api } from '../api.js';
import { useMeta } from '../context/MetaContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { todayInput } from '../utils.js';
import PageHeader from './PageHeader.jsx';
import RefSelect from './RefSelect.jsx';
import ImageUpload from './ImageUpload.jsx';
import { Spinner } from './Loading.jsx';

function initialValue(field, record) {
  if (record) {
    if (field.type === 'boolean') return Boolean(record[field.name]);
    return record[field.name] ?? (field.type === 'boolean' ? false : '');
  }
  if (field.type === 'boolean') return field.default !== undefined ? Boolean(field.default) : false;
  if (field.createOnly) return '';
  if (field.default !== undefined) return field.default;
  if (field.name === 'registration_date') return todayInput();
  if (field.type === 'select') return field.options?.[0] || '';
  return '';
}

function buildValues(resource, record) {
  const values = {};
  for (const field of resource.fields) {
    values[field.name] = initialValue(field, record);
  }
  return values;
}

export default function ResourceForm({
  resourceKey,
  recordId,
  basePath,
  detailPath,
  titleOverride,
  subtitle,
  footer,
  reloadToken = 0,
  onSaved,
}) {
  const { getResource } = useMeta();
  const { has } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const resource = getResource(resourceKey);
  const isEdit = Boolean(recordId);

  const [record, setRecord] = useState(null);
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [generalError, setGeneralError] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [priceReason, setPriceReason] = useState('');
  const [override, setOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const initialRef = useRef('{}');
  const savedRef = useRef(false);

  useEffect(() => {
    if (!resource) return undefined;
    let active = true;
    setLoading(true);
    setLoadError(null);
    setGeneralError(null);
    setErrors({});
    savedRef.current = false;
    if (isEdit) {
      api(`/${resourceKey}/${recordId}`)
        .then((data) => {
          if (!active) return;
          setRecord(data);
          const next = buildValues(resource, data);
          setValues(next);
          initialRef.current = JSON.stringify(next);
        })
        .catch((error) => active && setLoadError(error))
        .finally(() => active && setLoading(false));
    } else {
      const next = buildValues(resource, null);
      setRecord(null);
      setValues(next);
      initialRef.current = JSON.stringify(next);
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [resourceKey, recordId, resource, isEdit, reloadToken]);

  const dirty = useMemo(() => JSON.stringify(values) !== initialRef.current, [values]);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !savedRef.current && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Discard unsaved changes?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useEffect(() => {
    function beforeUnload(event) {
      if (!dirty || savedRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  const sections = useMemo(() => {
    if (!resource) return [];
    const groups = [];
    for (const field of resource.fields) {
      if (isEdit && field.createOnly) continue;
      const section = field.section || 'Details';
      let group = groups.find((g) => g.name === section);
      if (!group) {
        group = { name: section, fields: [] };
        groups.push(group);
      }
      group.fields.push(field);
    }
    return groups;
  }, [resource, isEdit]);

  if (!resource) {
    return <Spinner label="Loading form…" />;
  }

  if (loadError) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} />
        <div>
          <strong>Could not load this record</strong>
          <p>{loadError.message}</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => navigate(basePath)}>
          Back to list
        </button>
      </div>
    );
  }

  if (loading) return <Spinner label="Loading record…" />;

  const canWrite = resource.permissions?.write;
  const sale = Number(values.sale_price || 0);
  const minSale = Number(values.min_sale_price || 0);
  const belowMinimum = resourceKey === 'items' && minSale > 0 && sale < minSale;
  const canOverride = has('masters.archive');

  function setField(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  function buildPayload() {
    const payload = {};
    for (const field of resource.fields) {
      if (field.readOnly) continue;
      if (isEdit && field.createOnly) continue;
      if (!(field.name in values)) continue;
      let value = values[field.name];
      if (value === '') value = null;
      payload[field.name] = value;
    }
    if (resourceKey === 'items') {
      payload.price_reason = priceReason || undefined;
      if (belowMinimum) {
        payload.price_override = override;
        payload.price_override_reason = overrideReason;
      }
    }
    return payload;
  }

  async function submit(event, mode = 'save') {
    event?.preventDefault();
    if (saving || !canWrite) return;
    if (belowMinimum && !override) {
      setGeneralError('The sale price is below the minimum sale price. Enable the authorized override or correct the price.');
      return;
    }
    if (belowMinimum && override && !overrideReason.trim()) {
      setErrors((current) => ({ ...current, price_override_reason: 'Enter the reason for the override.' }));
      return;
    }
    setSaving(true);
    setErrors({});
    setGeneralError(null);
    try {
      const payload = buildPayload();
      const saved = isEdit
        ? await api(`/${resourceKey}/${recordId}`, { method: 'PUT', body: payload })
        : await api(`/${resourceKey}`, { method: 'POST', body: payload });
      savedRef.current = true;
      notify(`${resource.singular} ${isEdit ? 'updated' : 'created'}.`);
      if (onSaved) onSaved(saved);
      if (mode === 'new') {
        const next = buildValues(resource, null);
        setValues(next);
        initialRef.current = JSON.stringify(next);
        savedRef.current = false;
        setPriceReason('');
        setOverride(false);
        setOverrideReason('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        const target = detailPath ? detailPath(saved) : `${basePath}/${saved.id}`;
        navigate(target, { replace: isEdit });
      }
    } catch (error) {
      if (error.fields) {
        setErrors(error.fields);
        const first = Object.keys(error.fields)[0];
        setGeneralError(error.message || 'Please correct the highlighted fields.');
        if (first) {
          const el = document.querySelector(`[data-field="${first}"]`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el?.querySelector('input, select, textarea')?.focus();
        }
      } else {
        setGeneralError(error.message);
      }
      notify(error.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    if (dirty && !window.confirm('Discard unsaved changes?')) return;
    savedRef.current = true;
    navigate(basePath);
  }

  const heading = titleOverride || (isEdit ? `Edit ${resource.singular.toLowerCase()}` : `New ${resource.singular.toLowerCase()}`);

  return (
    <div className="form-page">
      <PageHeader
        title={heading}
        subtitle={subtitle || resource.description}
        backTo={basePath}
        backLabel={`Back to ${resource.title.toLowerCase()}`}
        actions={
          canWrite ? (
            <div className="header-buttons">
              {!isEdit ? (
                <button type="button" className="btn btn-secondary" onClick={(e) => submit(e, 'new')} disabled={saving}>
                  <Plus size={16} /> Save &amp; new
                </button>
              ) : null}
              <button type="submit" form="resource-form" className="btn btn-primary" disabled={saving}>
                {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          ) : null
        }
      />

      {!canWrite ? (
        <div className="alert alert-warning">
          <AlertCircle size={18} /> Your role can view this record but not change it.
        </div>
      ) : null}

      {generalError ? (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={18} />
          <div>
            <strong>Could not save</strong>
            <p>{generalError}</p>
          </div>
        </div>
      ) : null}

      <form id="resource-form" onSubmit={(e) => submit(e, 'save')} autoComplete="off" noValidate>
        {sections.map((section) => (
          <section className="form-card" key={section.name}>
            <h2>{section.name}</h2>
            <div className="form-grid">
              {section.fields.map((field) => (
                <Field
                  key={field.name}
                  field={field}
                  value={values[field.name]}
                  onChange={(value) => setField(field.name, value)}
                  error={errors[field.name]}
                  disabled={!canWrite || field.readOnly || saving}
                  isEdit={isEdit}
                />
              ))}
            </div>
          </section>
        ))}

        {resourceKey === 'items' ? (
          <section className="form-card">
            <h2>Price audit &amp; overrides</h2>
            <div className="form-grid">
              <label className="field field-full">
                <span className="field-label">Reason for price change (optional)</span>
                <input
                  value={priceReason}
                  onChange={(e) => setPriceReason(e.target.value)}
                  placeholder="e.g. Supplier price revision"
                  disabled={!canWrite || saving}
                />
                <span className="hint">Recorded with the before/after price values when a price field changes.</span>
              </label>
              {belowMinimum ? (
                <div className="field field-full override-box">
                  <div className="alert alert-warning">
                    <AlertCircle size={18} />
                    <div>
                      <strong>Sale price is below the minimum sale price.</strong>
                      <p>
                        Minimum allowed: {minSale.toFixed(2)}. An administrator or manager may override this with a
                        recorded reason.
                      </p>
                    </div>
                  </div>
                  {canOverride ? (
                    <>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={override}
                          onChange={(e) => setOverride(e.target.checked)}
                          disabled={saving}
                        />
                        <span>I am authorized and want to override the minimum sale price.</span>
                      </label>
                      {override ? (
                        <label className="field" data-field="price_override_reason">
                          <span className="field-label">
                            Override reason <em>*</em>
                          </span>
                          <input
                            value={overrideReason}
                            onChange={(e) => {
                              setOverrideReason(e.target.value);
                              setErrors((c) => ({ ...c, price_override_reason: undefined }));
                            }}
                            placeholder="Explain why this sale price is allowed"
                            disabled={saving}
                          />
                          {errors.price_override_reason ? (
                            <span className="field-error">{errors.price_override_reason}</span>
                          ) : null}
                        </label>
                      ) : null}
                    </>
                  ) : (
                    <p className="hint">Your role cannot override the minimum sale price.</p>
                  )}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={cancel} disabled={saving}>
            <ArrowLeft size={16} /> Cancel
          </button>
          {canWrite ? (
            <>
              {!isEdit ? (
                <button type="button" className="btn btn-secondary" onClick={(e) => submit(e, 'new')} disabled={saving}>
                  <Plus size={16} /> Save &amp; new
                </button>
              ) : null}
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
                {saving ? 'Saving…' : isEdit ? 'Save changes' : `Create ${resource.singular.toLowerCase()}`}
              </button>
            </>
          ) : null}
        </div>
      </form>

      {isEdit && record ? (
        <div className="record-meta">
          <span>Record #{record.id}</span>
          {record.created_at ? <span>Created {new Date(record.created_at).toLocaleString('en-PK')}</span> : null}
          {record.updated_at ? <span>Updated {new Date(record.updated_at).toLocaleString('en-PK')}</span> : null}
        </div>
      ) : null}

      {typeof footer === 'function' ? footer({ record, setField, values }) : footer}
    </div>
  );
}

function Field({ field, value, onChange, error, disabled, isEdit }) {
  const labelId = `field-${field.name}`;
  const common = {
    id: labelId,
    name: field.name,
    value: value ?? '',
    disabled,
    onChange: (e) => onChange(e.target.value),
    'aria-invalid': Boolean(error),
  };
  const type = field.type;
  let control;

  if (type === 'textarea') {
    control = <textarea rows={3} {...common} maxLength={field.max} />;
  } else if (type === 'select') {
    control = (
      <select {...common}>
        {!field.required ? <option value="">Select…</option> : null}
        {(field.options || []).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  } else if (type === 'ref') {
    control = (
      <RefSelect
        id={labelId}
        name={field.name}
        refName={field.ref}
        value={value || null}
        onChange={onChange}
        allowInline={Boolean(field.inline)}
        disabled={disabled}
        placeholder={`Select ${field.label.toLowerCase()}…`}
      />
    );
  } else if (type === 'boolean') {
    control = (
      <label className="switch-row">
        <input
          type="checkbox"
          checked={Boolean(value)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="switch" aria-hidden="true" />
        <span className="switch-copy">{value ? 'Yes' : 'No'}</span>
      </label>
    );
  } else if (type === 'image') {
    control = <ImageUpload value={value || null} onChange={onChange} disabled={disabled} />;
  } else {
    let inputType = 'text';
    let step;
    if (type === 'email') inputType = 'email';
    else if (type === 'date') inputType = 'date';
    else if (['money', 'qty', 'percent', 'number'].includes(type)) {
      inputType = 'number';
      step = type === 'qty' ? '0.001' : type === 'money' || type === 'percent' ? '0.01' : '1';
    }
    control = (
      <input
        {...common}
        type={inputType}
        step={step}
        min={['money', 'qty', 'percent', 'number'].includes(type) ? field.min ?? 0 : undefined}
        max={field.max && inputType === 'number' ? field.max : undefined}
        inputMode={['money', 'qty', 'percent', 'number', 'phone', 'ntn', 'cnic'].includes(type) ? 'decimal' : undefined}
        maxLength={inputType === 'text' || inputType === 'email' ? field.max : undefined}
        required={field.required && !isEdit}
        autoComplete="off"
      />
    );
  }

  const wide = type === 'textarea' || type === 'image';

  return (
    <div className={`field ${wide ? 'field-full' : ''} ${error ? 'has-error' : ''} ${disabled ? 'is-disabled' : ''}`} data-field={field.name}>
      <label htmlFor={labelId} className="field-label">
        {field.label}
        {field.required ? <em>*</em> : null}
        {field.readOnly ? <span className="field-tag">read-only</span> : null}
      </label>
      {control}
      {field.help ? <span className="hint">{field.help}</span> : null}
      {error ? <span className="field-error">{error}</span> : null}
    </div>
  );
}
