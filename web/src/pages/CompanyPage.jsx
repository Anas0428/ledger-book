import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Building2, Save, Loader2, AlertCircle, Info } from 'lucide-react';
import { api } from '../api.js';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import ImageUpload from '../components/ImageUpload.jsx';
import { Spinner } from '../components/Loading.jsx';
import { useMetaT } from '../i18n/meta.js';

const FIELDS = [
  { name: 'name', label: 'Company name', required: true, section: 'Identity', max: 200 },
  { name: 'legal_name', label: 'Legal name', section: 'Identity', max: 200 },
  { name: 'ntn', label: 'NTN', section: 'Identity', max: 30 },
  { name: 'cnic', label: 'CNIC', section: 'Identity', max: 30 },
  { name: 'phone', label: 'Phone', section: 'Contact', max: 40 },
  { name: 'email', label: 'Email', section: 'Contact', max: 200, type: 'email' },
  { name: 'website', label: 'Website', section: 'Contact', max: 250 },
  { name: 'address', label: 'Address', section: 'Location', max: 1000, type: 'textarea' },
  { name: 'city', label: 'City', section: 'Location', max: 120 },
  { name: 'country', label: 'Country', section: 'Location', max: 120 },
  { name: 'currency', label: 'Currency code', section: 'Presentation', max: 3, help: 'Three-letter ISO code, for example PKR.' },
  { name: 'locale', label: 'Locale', section: 'Presentation', max: 20, help: 'Used for number and date formatting, for example en-PK.' },
  { name: 'date_format', label: 'Date format', section: 'Presentation', type: 'select', options: ['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd', 'dd-MM-yyyy'] },
  { name: 'qty_precision', label: 'Quantity decimals', section: 'Presentation', type: 'number', min: 0, max: 4 },
  { name: 'money_precision', label: 'Money decimals', section: 'Presentation', type: 'number', min: 0, max: 4 },
];

function sections() {
  const list = [];
  for (const field of FIELDS) {
    let group = list.find((s) => s.name === field.section);
    if (!group) {
      group = { name: field.section, fields: [] };
      list.push(group);
    }
    group.fields.push(field);
  }
  return list;
}

export default function CompanyPage() {
  const { t } = useTranslation();
  const mt = useMetaT();
  const { refreshMeta, loadOptions } = useMeta();
  const { notify } = useToast();
  const [company, setCompany] = useState(null);
  const [form, setForm] = useState(null);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState(null);
  const [cityOptions, setCityOptions] = useState([]);

  useEffect(() => {
    let active = true;
    loadOptions('cities')
      .then((list) => active && setCityOptions(Array.isArray(list) ? list : []))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [loadOptions]);

  useEffect(() => {
    let active = true;
    api('/company')
      .then((data) => {
        if (!active) return;
        setCompany(data.company);
        setCanEdit(data.can_edit);
        setForm({ ...data.company });
      })
      .catch((err) => active && setGeneral(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  function setField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    if (saving || !canEdit) return;
    setSaving(true);
    setErrors({});
    setGeneral(null);
    try {
      const payload = {};
      for (const field of FIELDS) payload[field.name] = form[field.name] === '' ? null : form[field.name];
      payload.logo_path = form.logo_path || null;
      const data = await api('/company', { method: 'PUT', body: payload });
      setCompany(data.company);
      setForm({ ...data.company });
      notify(t('company.profileUpdated'));
      refreshMeta();
    } catch (error) {
      if (error.fields) setErrors(error.fields);
      setGeneral(error.message);
      notify(error.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Spinner label={t("company.loadingCompanyProfile")} />;
  if (!form) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} />
        <div>
          <strong>{t("company.couldNotLoadTheCompanyProfile")}</strong>
          <p>{general}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="form-page">
      <PageHeader
        eyebrow={t("company.administration")}
        title={t("company.companyProfile")}
        subtitle={t("company.businessIdentityUsedAcrossDocumentsExportsAnd")}
        actions={
          canEdit ? (
            <button form="company-form" type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
              {saving ? t('common.saving') : t('company.saveProfile')}
            </button>
          ) : null
        }
      />

      {!canEdit ? (
        <div className="alert alert-warning">
          <Info size={18} />{' '}{t("company.yourRoleCanViewTheCompanyProfile")}{' '}</div>
      ) : null}
      {general ? (
        <div className="alert alert-error">
          <AlertCircle size={18} /> {general}
        </div>
      ) : null}

      <div className="company-banner">
        <div className="company-logo">
          {form.logo_path ? <img src={`/api/uploads/${encodeURIComponent(form.logo_path)}`} alt="" /> : <Building2 size={26} />}
        </div>
        <div>
          <strong>{form.name || t('company.yourCompany')}</strong>
          <span>{[form.city, form.country].filter(Boolean).join(', ') || t('company.addAnAddressAndContactDetails')}</span>
        </div>
        <span className="muted small">{t("company.updated")}{' '}{company?.updated_at ? new Date(company.updated_at).toLocaleString('en-PK') : '—'}</span>
      </div>

      <form id="company-form" onSubmit={submit} autoComplete="off">
        {sections().map((section) => (
          <section className="form-card" key={section.name}>
            <h2>{mt(section.name)}</h2>
            <div className="form-grid">
              {section.fields.map((field) => (
                <label
                  key={field.name}
                  className={`field ${field.type === 'textarea' ? 'field-full' : ''} ${errors[field.name] ? 'has-error' : ''}`}
                >
                  <span className="field-label">
                    {mt(field.label)}
                    {field.required ? <em>*</em> : null}
                  </span>
                  {field.type === 'textarea' ? (
                    <textarea
                      rows={3}
                      value={form[field.name] ?? ''}
                      maxLength={field.max}
                      disabled={!canEdit || saving}
                      onChange={(e) => setField(field.name, e.target.value)}
                    />
                  ) : field.type === 'select' ? (
                    <select
                      value={form[field.name] ?? ''}
                      disabled={!canEdit || saving}
                      onChange={(e) => setField(field.name, e.target.value)}
                    >
                      {field.options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type === 'email' ? 'email' : field.type === 'number' ? 'number' : 'text'}
                      value={form[field.name] ?? ''}
                      maxLength={field.max}
                      min={field.min}
                      max={field.max}
                      list={field.name === 'city' ? 'company-city-options' : undefined}
                      disabled={!canEdit || saving}
                      onChange={(e) => setField(field.name, e.target.value)}
                    />
                  )}
                  {field.name === 'city' ? (
                    <datalist id="company-city-options">
                      {cityOptions.map((city) => (
                        <option
                          key={city.id}
                          value={city.label}
                          label={city.region ? `${city.label} — ${city.region}` : city.label}
                        />
                      ))}
                    </datalist>
                  ) : null}
                  {field.help ? <span className="hint">{mt(field.help)}</span> : null}
                  {errors[field.name] ? <span className="field-error">{errors[field.name]}</span> : null}
                </label>
              ))}
            </div>
          </section>
        ))}

        <section className="form-card">
          <h2>{t("company.branding")}</h2>
          <ImageUpload
            value={form.logo_path}
            onChange={(value) => setField('logo_path', value)}
            disabled={!canEdit || saving}
            label={t("company.uploadCompanyLogo")}
          />
        </section>

        {canEdit ? (
          <div className="form-actions">
            <span className="hint">{t("company.changesAreWrittenToTheAuditTrail")}</span>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
              {saving ? t('common.saving') : t('company.saveProfile')}
            </button>
          </div>
        ) : null}
      </form>
    </div>
  );
}
