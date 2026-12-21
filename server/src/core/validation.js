import { getSetting } from './settings.js';
import { toMinor } from './money.js';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isBlank(value) {
  return value === null || value === undefined || String(value).trim() === '';
}

/** Conditional field visibility driven by metadata such as showWhen. */
export function isFieldVisible(field, state = {}) {
  const condition = field?.showWhen;
  if (!condition || !condition.field) return true;
  const actual = state[condition.field];
  if (Array.isArray(condition.in)) return condition.in.map(String).includes(String(actual ?? ''));
  if (typeof condition.equals === 'boolean') return Boolean(actual) === condition.equals;
  return String(actual ?? '') === String(condition.equals ?? '');
}

export function cleanText(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).replace(/\r\n/g, '\n').trim();
  return s === '' ? null : s;
}

export function isValidDate(value) {
  if (!DATE_RE.test(String(value))) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function regexFromSetting(key, fallback) {
  const source = String(getSetting(key) || fallback);
  try {
    return new RegExp(source);
  } catch {
    return new RegExp(fallback);
  }
}

export function normalizePhone(value) {
  return String(value || '').replace(/[\s\-().]/g, '');
}

export function normalizeDigits(value) {
  return String(value || '').replace(/[\s-]/g, '');
}

/**
 * Validate and convert one field value according to its metadata definition.
 * Returns { value, error } where value is the storage representation.
 */
export function validateField(field, raw) {
  const label = field.label || field.name;
  let value = raw;

  if (field.type === 'boolean') {
    return { value: raw === true || raw === 1 || raw === '1' || raw === 'true' ? 1 : 0 };
  }

  if (isBlank(value)) {
    if (field.required) return { error: `${label} is required.` };
    // Numeric columns are NOT NULL in the schema; a cleared field means zero.
    if (['money', 'qty', 'percent', 'number'].includes(field.type)) return { value: 0 };
    return { value: null };
  }

  switch (field.type) {
    case 'text':
    case 'textarea':
    case 'image':
      value = cleanText(value);
      if (value && field.max && value.length > field.max) {
        return { error: `${label} must be ${field.max} characters or fewer.` };
      }
      if (field.type === 'image' && /[\\/]/.test(value)) {
        return { error: `${label} contains an invalid file reference.` };
      }
      return { value };

    case 'email': {
      const email = String(value).trim();
      if (!EMAIL_RE.test(email)) return { error: `${label} must be a valid email address.` };
      return { value: email };
    }

    case 'phone': {
      const display = String(value).trim();
      const normalized = normalizePhone(display);
      const re = regexFromSetting('validation.mobile_regex', '^(\\+?92|0)?3[0-9]{9}$');
      if (!re.test(normalized)) {
        return { error: `${label} does not match the configured mobile-number format.` };
      }
      return { value: display };
    }

    case 'cnic': {
      const display = String(value).trim();
      const normalized = normalizeDigits(display);
      const re = regexFromSetting('validation.cnic_regex', '^[0-9]{5}-?[0-9]{7}-?[0-9]$');
      if (!re.test(normalized)) return { error: `${label} does not match the configured CNIC format.` };
      return { value: display };
    }

    case 'ntn': {
      const display = String(value).trim();
      const normalized = normalizeDigits(display);
      const re = regexFromSetting('validation.ntn_regex', '^[0-9]{7,13}$');
      if (!re.test(normalized)) return { error: `${label} does not match the configured NTN format.` };
      return { value: display };
    }

    case 'date': {
      const s = String(value).slice(0, 10);
      if (!isValidDate(s)) return { error: `${label} must be a valid date.` };
      return { value: s };
    }

    case 'select': {
      const options = (field.options?.length
        ? field.options
        : (field.optionGroups || []).flatMap((group) => group.options || [])
      ).map(String);
      if (options.length && !options.includes(String(value))) {
        return { error: `${label} must be one of the configured values.` };
      }
      return { value: String(value) };
    }

    case 'ref': {
      const n = Number(value);
      if (!Number.isInteger(n) || n <= 0) return { error: `${label} must reference an existing value.` };
      return { value: n };
    }

    case 'money':
    case 'qty':
    case 'percent': {
      const minor = toMinor(value, field.type);
      if (!Number.isFinite(minor)) return { error: `${label} must be a valid number.` };
      const min = field.min !== undefined ? field.min : 0;
      const max = field.max;
      const major = minor / (field.type === 'money' ? 100 : field.type === 'qty' ? 1000 : 100);
      if (major < min) return { error: `${label} must be at least ${min}.` };
      if (max !== undefined && major > max) return { error: `${label} must be at most ${max}.` };
      return { value: minor };
    }

    case 'number': {
      const n = Number(value);
      if (!Number.isFinite(n)) return { error: `${label} must be a valid number.` };
      if (field.integer !== false && !Number.isInteger(n)) return { error: `${label} must be a whole number.` };
      if (field.min !== undefined && n < field.min) return { error: `${label} must be at least ${field.min}.` };
      if (field.max !== undefined && n > field.max) return { error: `${label} must be at most ${field.max}.` };
      return { value: n };
    }

    default:
      return { value: cleanText(value) };
  }
}

export function requireStrongPassword(password, minLength = 8) {
  const p = String(password ?? '');
  if (p.length < minLength) return `Password must be at least ${minLength} characters.`;
  if (p.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}
