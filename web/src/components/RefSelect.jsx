import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Plus, Loader2 } from 'lucide-react';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Modal from './Modal.jsx';
import SearchableSelect from './SearchableSelect.jsx';

export default function RefSelect({
  refName,
  value,
  onChange,
  placeholder,
  allowInline = false,
  disabled = false,
  name,
  id,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
  required = false,
}) {
  const { t } = useTranslation();
  const { options, loadOptions, createOption } = useMeta();
  const { notify } = useToast();
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const list = options[refName] || [];
  const searchable = refName === 'cities';
  const resolvedPlaceholder = placeholder || t('forms.selectPlaceholder');

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadOptions(refName)
      .catch(() => notify(t('common.couldNotLoadReferenceValues'), 'error'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [refName, loadOptions, notify]);

  async function addValue(event) {
    event.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const option = await createOption(refName, title.trim());
      onChange(option.id);
      setAdding(false);
      setTitle('');
      notify(option.existing ? t('common.existingValueSelected') : t('common.valueAddedAndSelected'));
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ref-select">
      <div className="ref-select-row">
        {searchable ? (
          <SearchableSelect
            id={id}
            name={name}
            value={value ?? null}
            options={list}
            onChange={onChange}
            placeholder={resolvedPlaceholder}
            disabled={disabled}
            loading={loading}
            required={required}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
          />
        ) : (
          <select
            id={id}
            name={name}
            value={value ?? ''}
            disabled={disabled || loading}
            aria-invalid={Boolean(ariaInvalid) || undefined}
            aria-describedby={ariaDescribedBy}
            aria-required={required || undefined}
            onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">{loading ? t('common.loading') : resolvedPlaceholder}</option>
            {list.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        )}
        {allowInline ? (
          <button
            type="button"
            className="icon-btn ref-add"
            title={t("common.addNewValue")}
            aria-label={t("common.addNewValue")}
            onClick={() => setAdding(true)}
            disabled={disabled}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {adding ? (
        <Modal
          title={t("common.addNewValue")}
          subtitle={t("common.theNewValueWillBeSavedImmediately")}
          onClose={() => setAdding(false)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>{t("common.cancel")}{' '}</button>
              <button type="submit" className="btn btn-primary" form="inline-ref-form" disabled={saving || !title.trim()}>
                {saving ? <><Loader2 size={15} className="spin" aria-hidden="true" />{' '}{t("common.saving")}</> : t('common.addValue')}
              </button>
            </>
          }
        >
          <form id="inline-ref-form" onSubmit={addValue}>
            <label className="field">
              <span className="field-label">{t("common.value")}</span>
              <input
                autoFocus
                value={title}
                maxLength={160}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("common.enterANewValue")}
              />
            </label>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
