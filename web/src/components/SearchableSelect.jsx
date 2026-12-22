import { useTranslation } from 'react-i18next';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

function normalize(value) {
  return String(value ?? '').trim().toLowerCase();
}

export default function SearchableSelect({
  id,
  name,
  value,
  options = [],
  onChange,
  placeholder,
  disabled = false,
  loading = false,
  required = false,
  emptyLabel,
  clearLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}) {
  const { t } = useTranslation();
  const resolvedPlaceholder = placeholder || t('forms.selectPlaceholder');
  const resolvedEmptyLabel = emptyLabel || t('common.noMatchesFound');
  const resolvedClearLabel = clearLabel || t('common.clearSelection');
  const generatedId = useId();
  const inputId = id || `${generatedId}-input`;
  const listboxId = `${inputId}-listbox`;
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const valueKey = value === null || value === undefined || value === '' ? '' : String(value);
  const selected = useMemo(
    () => options.find((option) => String(option.id) === valueKey) || null,
    [options, valueKey],
  );

  useEffect(() => {
    if (!open) setQuery(selected?.label ?? '');
  }, [selected?.label, open]);

  const effectiveQuery = selected && query === selected.label ? '' : query;
  const filtered = useMemo(() => {
    const terms = normalize(effectiveQuery).split(/\s+/).filter(Boolean);
    if (!terms.length) return options;
    return options.filter((option) => {
      const haystack = normalize(
        [option.label, option.region, ...(Array.isArray(option.aliases) ? option.aliases : [])]
          .filter(Boolean)
          .join(' '),
      );
      return terms.every((term) => haystack.includes(term));
    });
  }, [effectiveQuery, options]);

  useEffect(() => {
    if (!open || loading) return undefined;
    function handleOutside(event) {
      if (rootRef.current?.contains(event.target)) return;
      setOpen(false);
      setQuery(selected?.label ?? '');
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open, loading, selected?.label]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const element = document.getElementById(`${listboxId}-opt-${activeIndex}`);
    element?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, listboxId, open]);

  function openList() {
    if (disabled || loading) return;
    setOpen(true);
    if (selected) {
      const index = options.findIndex((option) => String(option.id) === valueKey);
      setActiveIndex(index >= 0 ? index : 0);
    } else {
      setActiveIndex(0);
    }
  }

  function choose(option) {
    setQuery(option.label);
    setOpen(false);
    setActiveIndex(-1);
    onChange(option.id);
  }

  function handleInputChange(event) {
    const next = event.target.value;
    setQuery(next);
    setOpen(true);
    setActiveIndex(0);
    if (!next.trim() || (selected && next !== selected.label)) {
      onChange(null);
    }
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) openList();
      else setActiveIndex((index) => (index + 1 >= filtered.length ? 0 : index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) openList();
      else setActiveIndex((index) => (index <= 0 ? filtered.length - 1 : index - 1));
    } else if (event.key === 'Enter') {
      if (open) {
        event.preventDefault();
        if (activeIndex >= 0 && filtered[activeIndex]) choose(filtered[activeIndex]);
      }
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault();
        setOpen(false);
        setQuery(selected?.label ?? '');
      }
    } else if (event.key === 'Tab') {
      setOpen(false);
      setQuery(selected?.label ?? '');
    }
  }

  function clear() {
    setQuery('');
    onChange(null);
    setOpen(true);
    setActiveIndex(0);
    inputRef.current?.focus();
  }

  const activeOption = open && activeIndex >= 0 ? filtered[activeIndex] : null;

  return (
    <div className={`searchable-select ${open ? 'is-open' : ''}`} ref={rootRef}>
      <div className="searchable-select-control">
        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type="text"
          autoComplete="off"
          spellCheck="false"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? `${listboxId}-opt-${activeIndex}` : undefined}
          aria-invalid={Boolean(ariaInvalid) || undefined}
          aria-describedby={ariaDescribedBy}
          aria-required={required || undefined}
          value={query}
          disabled={disabled || loading}
          placeholder={loading ? t('common.loading') : resolvedPlaceholder}
          onFocus={openList}
          onClick={() => !open && openList()}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
        />
        {(valueKey || query) && !disabled && !loading ? (
          <button
            type="button"
            className="searchable-select-action"
            aria-label={resolvedClearLabel}
            title={resolvedClearLabel}
            onMouseDown={(event) => event.preventDefault()}
            onClick={clear}
          >
            <X size={14} aria-hidden="true" />
          </button>
        ) : (
          <ChevronDown className="searchable-select-chevron" size={16} aria-hidden="true" />
        )}
      </div>
      {open && !loading ? (
        <ul className="searchable-options" id={listboxId} role="listbox">
          {filtered.length ? (
            filtered.map((option, index) => {
              const isSelected = String(option.id) === valueKey;
              return (
                <li
                  key={option.id}
                  id={`${listboxId}-opt-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  className={`searchable-option ${index === activeIndex ? 'is-active' : ''} ${isSelected ? 'is-selected' : ''}`}
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => choose(option)}
                  >
                    <span className="searchable-option-label">{option.label}</span>
                    {option.region ? <span className="searchable-option-meta">{option.region}</span> : null}
                  </button>
                </li>
              );
            })
          ) : (
            <li className="searchable-empty">{resolvedEmptyLabel}</li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
