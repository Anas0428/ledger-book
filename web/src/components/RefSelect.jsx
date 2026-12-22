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
  placeholder = 'Select…',
  allowInline = false,
  disabled = false,
  name,
  id,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
  required = false,
}) {
  const { options, loadOptions, createOption } = useMeta();
  const { notify } = useToast();
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const list = options[refName] || [];
  const searchable = refName === 'cities';

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadOptions(refName)
      .catch(() => notify('Could not load reference values.', 'error'))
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
      notify(option.existing ? 'Existing value selected.' : 'Value added and selected.');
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
            placeholder={placeholder}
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
            <option value="">{loading ? 'Loading…' : placeholder}</option>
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
            title="Add new value"
            aria-label="Add new value"
            onClick={() => setAdding(true)}
            disabled={disabled}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {adding ? (
        <Modal
          title="Add new value"
          subtitle="The new value will be saved immediately and selected in this form."
          onClose={() => setAdding(false)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" form="inline-ref-form" disabled={saving || !title.trim()}>
                {saving ? <><Loader2 size={15} className="spin" aria-hidden="true" /> Saving…</> : 'Add value'}
              </button>
            </>
          }
        >
          <form id="inline-ref-form" onSubmit={addValue}>
            <label className="field">
              <span className="field-label">Value</span>
              <input
                autoFocus
                value={title}
                maxLength={160}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter a new value"
              />
            </label>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
