import { useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Save, Plus, Loader2, Users } from 'lucide-react';
import { api, queryString } from '../api.js';
import { useMeta } from '../context/MetaContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { todayInput } from '../utils.js';
import { prefersReducedMotion } from '../hooks/useReducedMotion.js';
import PageHeader from './PageHeader.jsx';
import RefSelect from './RefSelect.jsx';
import ImageUpload from './ImageUpload.jsx';
import Modal from './Modal.jsx';
import SuccessCheck from './SuccessCheck.jsx';
import Badge from './Badge.jsx';
import { FormSkeleton } from './Loading.jsx';
import {
  PERSON_ROLE_BY_RESOURCE,
  PERSON_ROLE_LABELS,
  PERSON_ROLE_TONES,
  isPersonResource,
} from '../personRoles.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const STICKY_ON_NEW = {
  customers: ['customer_group_id', 'category_id', 'city_id', 'area_id', 'zone_id', 'sector_id', 'registration_date'],
  suppliers: ['supplier_group_id', 'city_id', 'area_id', 'zone_id', 'registration_date'],
  items: ['category_id', 'measure_id', 'brand_id', 'scan_type', 'tax_percent'],
};

const AUTOCOMPLETE_BY_NAME = {
  first_name: 'given-name',
  last_name: 'family-name',
  full_name: 'name',
  name: 'name',
  account_title: 'organization',
  company_name: 'organization',
  business_name: 'organization',
  email: 'email',
  mobile: 'tel',
  mobile2: 'tel',
  phone: 'tel',
  telephone: 'tel',
  whatsapp: 'tel',
  username: 'username',
};

function autocompleteFor(field) {
  if (field.type === 'email') return 'email';
  if (field.type === 'phone') return 'tel';
  return AUTOCOMPLETE_BY_NAME[field.name] || 'off';
}

function isFieldVisible(field, values) {
  const condition = field?.showWhen;
  if (!condition || !condition.field) return true;
  const actual = values[condition.field];
  if (Array.isArray(condition.in)) return condition.in.map(String).includes(String(actual ?? ''));
  if (typeof condition.equals === 'boolean') return Boolean(actual) === condition.equals;
  return String(actual ?? '') === String(condition.equals ?? '');
}

function selectOptions(field) {
  if (Array.isArray(field.options) && field.options.length) return field.options.map(String);
  return (field.optionGroups || []).flatMap((group) => (group.options || []).map(String));
}

function compileRegex(source, fallback) {
  try {
    return new RegExp(String(source || fallback));
  } catch {
    return new RegExp(fallback);
  }
}

function isValidDateString(value) {
  const s = String(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function validateField(field, raw, settings = {}) {
  const label = field.label || field.name;
  if (field.type === 'boolean') return null;
  const blank = raw === null || raw === undefined || String(raw).trim() === '';
  if (blank) return field.required ? `${label} is required.` : null;

  if (field.type === 'email') {
    if (!EMAIL_RE.test(String(raw).trim())) return `${label} must be a valid email address.`;
  } else if (field.type === 'image') {
    if (/[\\/]/.test(String(raw))) return `${label} contains an invalid file reference.`;
  } else if (field.type === 'phone') {
    const normalized = String(raw).trim().replace(/[\s\-().]/g, '');
    const re = compileRegex(settings.mobile_regex, '^(\\+?92|0)?3[0-9]{9}$');
    if (!re.test(normalized)) return `${label} does not match the configured mobile-number format.`;
  } else if (field.type === 'cnic') {
    const normalized = String(raw).trim().replace(/[\s-]/g, '');
    const re = compileRegex(settings.cnic_regex, '^[0-9]{5}-?[0-9]{7}-?[0-9]$');
    if (!re.test(normalized)) return `${label} does not match the configured CNIC format.`;
  } else if (field.type === 'ntn') {
    const normalized = String(raw).trim().replace(/[\s-]/g, '');
    const re = compileRegex(settings.ntn_regex, '^[0-9]{7,13}$');
    if (!re.test(normalized)) return `${label} does not match the configured NTN format.`;
  } else if (['money', 'qty', 'percent'].includes(field.type)) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return `${label} must be a valid number.`;
    const min = field.min !== undefined ? Number(field.min) : 0;
    if (n < min) return `${label} must be at least ${min}.`;
    if (field.max !== undefined && n > Number(field.max)) return `${label} must be at most ${field.max}.`;
  } else if (field.type === 'number') {
    const n = Number(raw);
    if (!Number.isFinite(n)) return `${label} must be a valid number.`;
    if (field.integer !== false && !Number.isInteger(n)) return `${label} must be a whole number.`;
    if (field.min !== undefined && n < Number(field.min)) return `${label} must be at least ${field.min}.`;
    if (field.max !== undefined && n > Number(field.max)) return `${label} must be at most ${field.max}.`;
  } else if (['text', 'textarea'].includes(field.type)) {
    if (field.max && String(raw).trim().length > Number(field.max)) {
      return `${label} must be ${field.max} characters or fewer.`;
    }
  } else if (field.type === 'date') {
    if (!isValidDateString(raw)) return `${label} must be a valid date.`;
  } else if (field.type === 'select') {
    const options = selectOptions(field);
    if (options.length && !options.includes(String(raw))) return `${label} must be one of the configured values.`;
  } else if (field.type === 'ref') {
    const n = Number(raw);
    if (!Number.isInteger(n) || n <= 0) return `${label} must reference an existing value.`;
  }
  return null;
}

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
  const { getResource, settings } = useMeta();
  const { has } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const resource = getResource(resourceKey);
  const isEdit = Boolean(recordId);
  const personResource = isPersonResource(resourceKey);
  const currentPersonRole = PERSON_ROLE_BY_RESOURCE[resourceKey] || null;

  const [record, setRecord] = useState(null);
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [generalError, setGeneralError] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [personMatch, setPersonMatch] = useState(null);
  const [priceReason, setPriceReason] = useState('');
  const [override, setOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [savedNote, setSavedNote] = useState(null);
  const [discardTarget, setDiscardTarget] = useState(null);
  const initialRef = useRef('{}');
  const savedRef = useRef(false);
  const inFlightRef = useRef(false);
  const savedTimerRef = useRef(null);

  useEffect(
    () => () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!resource) return undefined;
    let active = true;
    setLoading(true);
    setLoadError(null);
    setGeneralError(null);
    setSavedNote(null);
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

  useEffect(() => {
    if (!personResource || isEdit) {
      setPersonMatch(null);
      return undefined;
    }
    const mobile = String(values.mobile || '').trim();
    if (mobile.replace(/[^0-9]/g, '').length < 10) {
      setPersonMatch(null);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(() => {
      api(`/people/lookup${queryString({ mobile })}`)
        .then((data) => {
          if (active) setPersonMatch(data?.match || null);
        })
        .catch(() => {
          if (active) setPersonMatch(null);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [personResource, isEdit, values.mobile]);

  const dirty = useMemo(() => JSON.stringify(values) !== initialRef.current, [values]);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !savedRef.current && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (blocker.state === 'blocked') setDiscardTarget('leave');
  }, [blocker.state]);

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
    return <FormSkeleton />;
  }

  if (loadError) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} aria-hidden="true" />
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

  if (loading) return <FormSkeleton />;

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

  function focusField(name) {
    const el = document.querySelector(`[data-field="${name}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
    const target = el.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
    target?.focus({ preventScroll: true });
  }

  function onBlurValidate(field) {
    if (field.readOnly) return;
    if (!isFieldVisible(field, values)) return;
    const message = validateField(field, values[field.name], settings);
    setErrors((current) => {
      if (message) {
        if (current[field.name] === message) return current;
        return { ...current, [field.name]: message };
      }
      if (!current[field.name]) return current;
      const next = { ...current };
      delete next[field.name];
      return next;
    });
  }

  function validateAll() {
    const next = {};
    for (const field of resource.fields) {
      if (field.readOnly) continue;
      if (isEdit && field.createOnly) continue;
      if (!isFieldVisible(field, values)) continue;
      const message = validateField(field, values[field.name], settings);
      if (message) next[field.name] = message;
    }
    if (belowMinimum && override && !overrideReason.trim()) {
      next.price_override_reason = 'Enter the reason for the override.';
    }
    return next;
  }

  function buildPayload() {
    const payload = {};
    for (const field of resource.fields) {
      if (field.readOnly) continue;
      if (isEdit && field.createOnly) continue;
      if (!isFieldVisible(field, values)) continue;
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

  function valuesAfterSaveAndNew() {
    const next = buildValues(resource, null);
    for (const name of STICKY_ON_NEW[resourceKey] || []) {
      if (!(name in values)) continue;
      if (name === 'registration_date') {
        next[name] = todayInput();
        continue;
      }
      next[name] = values[name];
    }
    return next;
  }

  async function submit(event, mode = 'save') {
    event?.preventDefault();
    if (inFlightRef.current || saving || !canWrite) return;
    if (belowMinimum && !override) {
      setGeneralError('The sale price is below the minimum sale price. Enable the authorized override or correct the price.');
      focusField('sale_price');
      return;
    }
    const clientErrors = validateAll();
    if (Object.keys(clientErrors).length) {
      setErrors(clientErrors);
      setGeneralError('Please correct the highlighted fields.');
      focusField(Object.keys(clientErrors)[0]);
      return;
    }
    inFlightRef.current = true;
    setSaving(true);
    setErrors({});
    setGeneralError(null);
    setSavedNote(null);
    try {
      const payload = buildPayload();
      const saved = isEdit
        ? await api(`/${resourceKey}/${recordId}`, { method: 'PUT', body: payload })
        : await api(`/${resourceKey}`, { method: 'POST', body: payload });
      savedRef.current = true;
      notify(`${resource.singular} ${isEdit ? 'updated' : 'created'}.`);
      if (onSaved) onSaved(saved);
      if (mode === 'new') {
        const next = valuesAfterSaveAndNew();
        setValues(next);
        initialRef.current = JSON.stringify(next);
        savedRef.current = false;
        setPriceReason('');
        setOverride(false);
        setOverrideReason('');
        setSavedNote(`${resource.singular} created.`);
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        savedTimerRef.current = setTimeout(() => setSavedNote(null), 2600);
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        requestAnimationFrame(() => {
          document
            .querySelector('#resource-form input:not([type="hidden"]):not([disabled]), #resource-form select:not([disabled]), #resource-form textarea:not([disabled])')
            ?.focus({ preventScroll: true });
        });
      } else {
        const target = detailPath ? detailPath(saved) : `${basePath}/${saved.id}`;
        navigate(target, { replace: isEdit });
      }
    } catch (error) {
      if (error.fields) {
        setErrors(error.fields);
        const first = Object.keys(error.fields)[0];
        setGeneralError(error.message || 'Please correct the highlighted fields.');
        if (first) focusField(first);
      } else {
        setGeneralError(error.message);
      }
      notify(error.message, 'error');
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  }

  function cancel() {
    if (dirty && !savedRef.current) {
      setDiscardTarget('cancel');
      return;
    }
    savedRef.current = true;
    navigate(basePath);
  }

  function confirmDiscard() {
    const target = discardTarget;
    setDiscardTarget(null);
    if (target === 'leave') {
      blocker.proceed();
    } else if (target === 'cancel') {
      savedRef.current = true;
      navigate(basePath);
    }
  }

  function keepEditing() {
    if (discardTarget === 'leave' && blocker.state === 'blocked') blocker.reset();
    setDiscardTarget(null);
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
                  <Plus size={16} aria-hidden="true" /> Save &amp; new
                </button>
              ) : null}
              <button
                type="submit"
                form="resource-form"
                className={`btn btn-primary save-btn ${saving ? 'is-busy' : ''}`}
                disabled={saving}
                aria-busy={saving}
              >
                <span className="save-progress" aria-hidden="true" />
                {saving ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          ) : null
        }
      />

      {savedNote ? (
        <div className="alert alert-success form-success" role="status">
          <SuccessCheck label={savedNote} />
        </div>
      ) : null}

      {personResource && isEdit && record?.person_roles?.length > 1 ? (
        <div className="alert alert-info person-match-banner">
          <Users size={18} aria-hidden="true" />
          <div>
            <strong>Person code {record.person_code || '—'} — linked across roles</strong>
            <p>
              This person is also linked as{' '}
              {record.person_roles
                .filter((role) => role !== currentPersonRole)
                .map((role) => PERSON_ROLE_LABELS[role] || role)
                .join(', ')}
              . Records with the same mobile number share this code.
            </p>
            <span className="person-role-chips">
              {record.person_roles.map((role) => (
                <Badge key={role} tone={PERSON_ROLE_TONES[role] || 'gray'}>
                  {PERSON_ROLE_LABELS[role] || role}
                </Badge>
              ))}
            </span>
          </div>
        </div>
      ) : null}

      {personResource && !isEdit && personMatch ? (
        <div
          className={`alert ${personMatch.roles?.includes(currentPersonRole) ? 'alert-warning' : 'alert-info'} person-match-banner`}
          role="status"
        >
          <Users size={18} aria-hidden="true" />
          <div>
            <strong>
              {personMatch.roles?.includes(currentPersonRole)
                ? `This mobile number is already registered as a ${resource.singular.toLowerCase()}`
                : `Existing person found${personMatch.code ? ` — code ${personMatch.code}` : ''}`}
            </strong>
            <p>
              {personMatch.roles?.includes(currentPersonRole)
                ? `${personMatch.name || 'An existing record'}${personMatch.code ? ` (code ${personMatch.code})` : ''} already uses this mobile number. Open that record instead of creating a duplicate.`
                : `${personMatch.name || 'A record with this mobile number'} already exists. This ${resource.singular.toLowerCase()} will use ${personMatch.code ? `the same code (${personMatch.code})` : 'the same person code'}.`}
            </p>
            <span className="person-role-chips">
              {(personMatch.roles || []).map((role) => (
                <Badge key={role} tone={PERSON_ROLE_TONES[role] || 'gray'}>
                  {PERSON_ROLE_LABELS[role] || role}
                </Badge>
              ))}
            </span>
          </div>
        </div>
      ) : null}

      {!canWrite ? (
        <div className="alert alert-warning">
          <AlertCircle size={18} aria-hidden="true" /> Your role can view this record but not change it.
        </div>
      ) : null}

      {generalError ? (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <div>
            <strong>Could not save</strong>
            <p>{generalError}</p>
          </div>
        </div>
      ) : null}

      <form id="resource-form" onSubmit={(e) => submit(e, 'save')} autoComplete="off" noValidate>
        {sections.map((section) => {
          const visibleFields = section.fields.filter((field) => isFieldVisible(field, values));
          if (!visibleFields.length) return null;
          return (
            <section className="form-card" key={section.name}>
              <h2>{section.name}</h2>
              <div className="form-grid">
                {visibleFields.map((field) => (
                  <Field
                    key={field.name}
                    field={field}
                    value={values[field.name]}
                    onChange={(value) => setField(field.name, value)}
                    onBlurValidate={() => onBlurValidate(field)}
                    error={errors[field.name]}
                    disabled={!canWrite || field.readOnly || saving}
                    isEdit={isEdit}
                  />
                ))}
              </div>
            </section>
          );
        })}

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
                    <AlertCircle size={18} aria-hidden="true" />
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
                            aria-invalid={Boolean(errors.price_override_reason)}
                          />
                          {errors.price_override_reason ? (
                            <span className="field-error" role="alert">{errors.price_override_reason}</span>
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
            <ArrowLeft size={16} aria-hidden="true" /> Cancel
          </button>
          {canWrite ? (
            <>
              {!isEdit ? (
                <button type="button" className="btn btn-secondary" onClick={(e) => submit(e, 'new')} disabled={saving}>
                  <Plus size={16} aria-hidden="true" /> Save &amp; new
                </button>
              ) : null}
              <button
                type="submit"
                className={`btn btn-primary save-btn ${saving ? 'is-busy' : ''}`}
                disabled={saving}
                aria-busy={saving}
              >
                <span className="save-progress" aria-hidden="true" />
                {saving ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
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

      {discardTarget ? (
        <Modal
          title="Discard unsaved changes?"
          subtitle="Your edits on this form have not been saved."
          size="sm"
          danger
          onClose={keepEditing}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={keepEditing} data-autofocus>
                Keep editing
              </button>
              <button type="button" className="btn btn-danger" onClick={confirmDiscard}>
                Discard changes
              </button>
            </>
          }
        >
          <p>Leaving this page will remove everything you have entered so far.</p>
        </Modal>
      ) : null}
    </div>
  );
}

function Field({ field, value, onChange, onBlurValidate, error, disabled, isEdit }) {
  const labelId = `field-${field.name}`;
  const hintId = `${labelId}-hint`;
  const errorId = `${labelId}-error`;
  const describedBy = [field.help ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  const common = {
    id: labelId,
    name: field.name,
    value: value ?? '',
    disabled,
    onChange: (e) => onChange(e.target.value),
    onBlur: onBlurValidate,
    'aria-invalid': Boolean(error),
    'aria-describedby': describedBy,
    'aria-required': field.required || undefined,
  };
  const type = field.type;
  let control;

  if (type === 'textarea') {
    control = <textarea rows={3} {...common} maxLength={field.max} />;
  } else if (type === 'select') {
    const options = selectOptions(field);
    const current = value === null || value === undefined ? '' : String(value);
    const legacy = current !== '' && !options.includes(current);
    const placeholder = field.placeholder || 'Select…';
    const optionList = field.optionGroups?.length
      ? field.optionGroups.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {(group.options || []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </optgroup>
        ))
      : (field.options || []).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ));
    control = (
      <select {...common}>
        {!field.required || current === '' ? <option value="">{placeholder}</option> : null}
        {legacy ? <option value={current}>{current}</option> : null}
        {optionList}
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
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        required={field.required}
      />
    );
  } else if (type === 'boolean') {
    control = (
      <label className="switch-row">
        <input
          id={labelId}
          name={field.name}
          type="checkbox"
          checked={Boolean(value)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={describedBy}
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
    let inputMode;
    if (['money', 'qty', 'percent'].includes(type)) inputMode = 'decimal';
    else if (type === 'number') inputMode = field.integer === false ? 'decimal' : 'numeric';
    else if (type === 'phone') inputMode = 'tel';
    else if (type === 'cnic' || type === 'ntn') inputMode = 'numeric';

    control = (
      <input
        {...common}
        type={inputType}
        step={step}
        min={['money', 'qty', 'percent', 'number'].includes(type) ? field.min ?? 0 : undefined}
        max={field.max !== undefined && inputType === 'number' ? field.max : undefined}
        inputMode={inputMode}
        maxLength={inputType === 'text' || inputType === 'email' ? field.max : undefined}
        placeholder={field.placeholder}
        autoComplete={autocompleteFor(field)}
      />
    );
  }

  const wide = type === 'textarea' || type === 'image';
  const labelledControl = type !== 'boolean' && type !== 'image';

  return (
    <div className={`field ${wide ? 'field-full' : ''} ${error ? 'has-error' : ''} ${disabled ? 'is-disabled' : ''}`} data-field={field.name}>
      <label htmlFor={labelledControl ? labelId : undefined} className="field-label">
        {field.label}
        {field.required ? <em aria-hidden="true">*</em> : null}
        {field.readOnly ? <span className="field-tag">read-only</span> : null}
      </label>
      {control}
      {field.help ? <span className="hint" id={hintId}>{field.help}</span> : null}
      {error ? <span className="field-error" id={errorId} aria-live="polite">{error}</span> : null}
    </div>
  );
}
