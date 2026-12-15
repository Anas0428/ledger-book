/**
 * Exact-value helpers for money, quantities and percentages.
 * Persisted values are integers (minor units) so financial arithmetic is not
 * subject to binary floating-point drift (DAT-008).
 */
export const SCALES = { money: 100, qty: 1000, percent: 100 };

export function scaleFor(type) {
  return SCALES[type] ?? 1;
}

export function toMinor(value, type) {
  if (value === null || value === undefined || value === '') return null;
  const normalized = typeof value === 'string' ? value.replace(/,/g, '').trim() : value;
  const n = Number(normalized);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * scaleFor(type));
}

export function fromMinor(value, type) {
  if (value === null || value === undefined) return null;
  const scale = scaleFor(type);
  return Number((Number(value) / scale).toFixed(type === 'qty' ? 3 : 2));
}

export function formatMoney(minor, currency = 'PKR') {
  const amount = Number(minor || 0) / 100;
  try {
    return new Intl.NumberFormat('en-PK', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}
