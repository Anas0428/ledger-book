import { getDb, nowIso } from '../db/database.js';

/**
 * Documented application settings. Every value is stored as JSON in the
 * settings table and validated before it is saved (FR-SET-023 / FR-SET-024).
 */
export const SETTING_DEFS = [
  {
    key: 'security.min_password_length',
    label: 'Minimum password length',
    group: 'Security',
    type: 'number',
    min: 8,
    max: 128,
    default: 8,
    effect: 'Minimum number of characters required when a password is created or changed.',
  },
  {
    key: 'security.idle_minutes',
    label: 'Idle timeout (minutes)',
    group: 'Security',
    type: 'number',
    min: 5,
    max: 480,
    default: 30,
    effect: 'A session expires after this period without activity.',
  },
  {
    key: 'validation.mobile_regex',
    label: 'Mobile number rule (regular expression)',
    group: 'Validation',
    type: 'text',
    max: 250,
    default: '^(\\+?92|0)?3[0-9]{9}$',
    effect: 'Applied to customer, supplier and employee mobile numbers after removing spaces and dashes.',
  },
  {
    key: 'validation.cnic_regex',
    label: 'CNIC rule (regular expression)',
    group: 'Validation',
    type: 'text',
    max: 250,
    default: '^[0-9]{5}-?[0-9]{7}-?[0-9]$',
    effect: 'Applied to optional CNIC values. Leave a record blank to skip CNIC validation.',
  },
  {
    key: 'validation.ntn_regex',
    label: 'NTN rule (regular expression)',
    group: 'Validation',
    type: 'text',
    max: 250,
    default: '^[0-9]{7,13}$',
    effect: 'Applied to optional NTN values.',
  },
  {
    key: 'backup.auto_enabled',
    label: 'Enable automatic daily backup',
    group: 'Backup',
    type: 'boolean',
    default: false,
    effect: 'Runs one backup per day at the configured hour while the application is open.',
  },
  {
    key: 'backup.hour',
    label: 'Automatic backup hour (0–23)',
    group: 'Backup',
    type: 'number',
    min: 0,
    max: 23,
    default: 2,
    effect: 'Local time hour at which the daily backup is attempted.',
  },
  {
    key: 'backup.destination',
    label: 'Backup destination folder',
    group: 'Backup',
    type: 'text',
    max: 500,
    default: '',
    effect: 'Absolute folder used for backups. Leave blank to use the application data folder.',
  },
  {
    key: 'backup.retention',
    label: 'Backups to retain',
    group: 'Backup',
    type: 'number',
    min: 1,
    max: 365,
    default: 14,
    effect: 'Oldest automatic backups beyond this count are removed.',
  },
  {
    key: 'item.custom1_label',
    label: 'Item custom field 1 label',
    group: 'Items',
    type: 'text',
    max: 60,
    default: 'Colour',
    effect: 'Label shown for the first configurable item field and its search criterion.',
  },
  {
    key: 'item.custom2_label',
    label: 'Item custom field 2 label',
    group: 'Items',
    type: 'text',
    max: 60,
    default: 'Size',
    effect: 'Label shown for the second configurable item field and its search criterion.',
  },
  {
    key: 'item.custom3_label',
    label: 'Item custom field 3 label',
    group: 'Items',
    type: 'text',
    max: 60,
    default: 'Model',
    effect: 'Label shown for the third configurable item field and its search criterion.',
  },
  {
    key: 'backup.last_run',
    label: 'Last automatic backup date',
    group: 'Backup',
    type: 'text',
    default: '',
    hidden: true,
    effect: 'Internal marker used by the automatic backup scheduler.',
  },
  {
    key: 'ui.page_size',
    label: 'Default list page size',
    group: 'Interface',
    type: 'number',
    min: 5,
    max: 200,
    default: 20,
    effect: 'Number of rows requested initially by list screens.',
  },
];

export const SETTING_MAP = new Map(SETTING_DEFS.map((s) => [s.key, s]));
// Settings change rarely and the save path invalidates this cache explicitly, so
// a longer TTL removes a database round trip from nearly every API request.
const CACHE_TTL_MS = 60_000;
let cache = { at: 0, values: null };
let inflight = null;
let cacheGeneration = 0;

function defaults() {
  const values = {};
  for (const def of SETTING_DEFS) values[def.key] = def.default;
  return values;
}

/**
 * Load settings from Postgres into the in-memory cache. Called by the auth
 * middleware on each request (TTL-guarded) so synchronous readers always see
 * fresh values.
 */
export async function warmSettings() {
  const now = Date.now();
  if (cache.values && now - cache.at < CACHE_TTL_MS) return cache.values;
  if (inflight) return inflight;
  const generation = cacheGeneration;
  const request = (async () => {
    try {
      const rows = await getDb().prepare('SELECT key, value FROM settings').all();
      const values = defaults();
      for (const row of rows) {
        try {
          values[row.key] = JSON.parse(row.value);
        } catch {
          values[row.key] = row.value;
        }
      }
      if (generation === cacheGeneration) cache = { at: Date.now(), values };
      return values;
    } finally {
      if (inflight === request) inflight = null;
    }
  })();
  inflight = request;
  return request;
}

export async function readAllSettings() {
  return warmSettings();
}

/** Synchronous read of the warm cache; falls back to defaults if cold. */
export function getSetting(key) {
  const values = cache.values || defaults();
  return values[key] ?? SETTING_MAP.get(key)?.default;
}

export function invalidateSettingsCache() {
  cacheGeneration += 1;
  inflight = null;
  cache = { at: 0, values: null };
}

export async function saveSetting(key, value, userId) {
  const def = SETTING_MAP.get(key);
  if (!def) throw new Error(`Unknown setting: ${key}`);
  await getDb()
    .prepare(
      `INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value,
         updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    )
    .run(key, JSON.stringify(value), nowIso(), userId ?? null);
  invalidateSettingsCache();
}

/** Validate a single setting value against its documented definition. */
export function validateSetting(def, value) {
  if (def.type === 'number') {
    const n = Number(value);
    if (!Number.isFinite(n)) return 'Enter a valid number.';
    if (!Number.isInteger(n)) return 'Enter a whole number.';
    if (def.min !== undefined && n < def.min) return `Value must be at least ${def.min}.`;
    if (def.max !== undefined && n > def.max) return `Value must be at most ${def.max}.`;
    return null;
  }
  if (def.type === 'boolean') {
    return typeof value === 'boolean' ? null : 'Select on or off.';
  }
  const text = String(value ?? '');
  if (def.max && text.length > def.max) return `Value must be ${def.max} characters or fewer.`;
  if (def.key.endsWith('_regex')) {
    try {
      new RegExp(text);
    } catch {
      return 'Enter a valid regular expression.';
    }
  }
  return null;
}
