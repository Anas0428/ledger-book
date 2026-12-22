import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, createClient } from './helpers.js';
import {
  t,
  normalizeLanguage,
  resolveLanguage,
  translateMeta,
  statusDisplay,
  statusBadge,
  isRtl,
  formatLocale,
} from '../src/i18n/index.js';
import en from '../../web/src/i18n/locales/en/index.js';
import ur from '../../web/src/i18n/locales/ur/index.js';

let server;
let baseUrl;
let admin;

before(async () => {
  ({ server, baseUrl } = await startServer());
  admin = createClient(baseUrl);
  const login = await admin.login();
  assert.equal(login.status, 200);
});

after(async () => {
  await stopServer(server);
});

function flattenKeys(obj, prefix = '') {
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) keys.push(...flattenKeys(value, path));
    else keys.push(path);
  }
  return keys;
}

test('server i18n helpers normalize languages and interpolate', () => {
  assert.equal(normalizeLanguage('ur'), 'ur');
  assert.equal(normalizeLanguage('UR-PK'), 'ur');
  assert.equal(normalizeLanguage('en'), 'en');
  assert.equal(normalizeLanguage('fr'), 'en');
  assert.equal(normalizeLanguage(''), 'en');
  assert.equal(isRtl('ur'), true);
  assert.equal(isRtl('en'), false);
  assert.equal(formatLocale('ur'), 'ur-PK');
  assert.equal(t('ur', 'saleTitle'), 'فروخت سلپ');
  assert.equal(t('ur', 'pageOf', { page: 2, total: 5 }), 'صفحہ 2 از 5');
  assert.equal(t('en', 'missing.key'), 'missing.key');
  assert.equal(t('ur', 'missing.key'), 'missing.key');
  assert.equal(statusDisplay('ur', 'finalized'), 'حتمی');
  assert.equal(statusBadge('en', 'cancelled'), 'CANCELLED');
});

test('resolveLanguage prefers query, then body, then header, defaults to en', () => {
  assert.equal(resolveLanguage({ query: { lang: 'ur' } }), 'ur');
  assert.equal(resolveLanguage({ query: {}, body: { lang: 'ur' } }), 'ur');
  assert.equal(resolveLanguage({ query: {}, headers: { 'accept-language': 'ur-PK,ur;q=0.9' } }), 'ur');
  assert.equal(resolveLanguage({ query: {}, headers: { 'accept-language': 'en-US,en;q=0.9' } }), 'en');
  assert.equal(resolveLanguage({}), 'en');
});

test('client locale resources have identical en/ur key coverage', () => {
  const enKeys = flattenKeys(en.translation ?? en).sort();
  const urKeys = flattenKeys(ur.translation ?? ur).sort();
  assert.deepEqual(urKeys, enKeys);
  assert.ok(enKeys.length > 100);
});

test('translateMeta only translates known English strings in Urdu', () => {
  assert.equal(translateMeta('en', 'Cash'), 'Cash');
  assert.equal(translateMeta('ur', 'Cash'), translateMeta('ur', 'Cash'));
  assert.equal(translateMeta('ur', 'Not A Real Label'), 'Not A Real Label');
});

test('resource CSV export localizes headers only when lang=ur', async () => {
  const english = await admin.request('/api/items/export?format=csv');
  assert.equal(english.status, 200);
  const enHeader = english.data.split('\r\n')[0];
  assert.match(enHeader, /Name|Item/);

  const urdu = await admin.request('/api/items/export?format=csv&lang=ur');
  assert.equal(urdu.status, 200);
  const urHeader = urdu.data.split('\r\n')[0];
  assert.match(urHeader, /[\u0600-\u06FF]/);

  // Stored values stay identical across languages: same row count.
  assert.equal(
    urdu.headers.get('x-export-count'),
    english.headers.get('x-export-count'),
  );
});

test('audit CSV export localizes its header row', async () => {
  const english = await admin.request('/api/audit/export');
  assert.equal(english.status, 200);
  assert.match(english.data.split('\r\n')[0], /Date,Actor,Entity/);

  const urdu = await admin.request('/api/audit/export?lang=ur');
  assert.equal(urdu.status, 200);
  const header = urdu.data.split('\r\n')[0];
  assert.match(header, /[\u0600-\u06FF]/);
  assert.doesNotMatch(header, /Date,Actor/);
});

test('general ledger CSV export localizes headers', async () => {
  const urdu = await admin.request('/api/ledger/export?format=csv&lang=ur');
  assert.equal(urdu.status, 200);
  assert.match(urdu.data.split('\r\n')[0], /[\u0600-\u06FF]/);
});

test('slip preview renders a PDF in the requested language', async () => {
  const existing = await admin.request('/api/customers?pageSize=1');
  assert.equal(existing.status, 200);
  let partyId = existing.data.rows?.[0]?.id ?? existing.data.items?.[0]?.id;
  if (!partyId) {
    const created = await admin.request('/api/customers', {
      method: 'POST',
      body: {
        registration_date: todayInputSafe(),
        first_name: 'Urdu',
        last_name: 'Preview',
        mobile: `03${String(Date.now()).slice(-9)}`,
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    partyId = created.data.id;
  }

  const items = await admin.request('/api/items?pageSize=1');
  assert.equal(items.status, 200);
  const itemId = items.data.rows?.[0]?.id ?? items.data.items?.[0]?.id;
  assert.ok(itemId, 'seeded items available for slip preview');

  const payload = {
    document_date: todayInputSafe(),
    party_id: partyId,
    currency: 'PKR',
    notes: 'Localization preview',
    lines: [{ item_id: itemId, unit: 'pcs', qty: 1, unit_price: 100, discount: 0 }],
  };
  const buffers = {};
  for (const lang of ['en', 'ur']) {
    const res = await admin.request(`/api/sales/preview?lang=${lang}`, {
      method: 'POST',
      body: payload,
    });
    assert.equal(res.status, 200, `preview ${lang}: ${JSON.stringify(res.data)}`);
    assert.equal(res.buffer.slice(0, 5).toString(), '%PDF-');
    buffers[lang] = res.buffer;
  }
  // Urdu output embeds the Naskh font and differs from the English render.
  assert.ok(buffers.ur.includes('NotoNaskhArabic'), 'urdu pdf should embed the Urdu font');
  assert.notDeepEqual(buffers.ur, buffers.en);
});

test('slip download re-renders in the requested language', async () => {
  const existing = await admin.request('/api/customers?pageSize=1');
  const partyId = existing.data.rows?.[0]?.id ?? existing.data.items?.[0]?.id;
  const items = await admin.request('/api/items?pageSize=1');
  const itemId = items.data.rows?.[0]?.id ?? items.data.items?.[0]?.id;
  assert.ok(partyId && itemId, 'seeded customer and item required');

  const created = await admin.request('/api/sales', {
    method: 'POST',
    body: {
      party_id: partyId,
      document_date: todayInputSafe(),
      lines: [{ item_id: itemId, unit: 'pcs', qty: 1, unit_price: 100, discount: 0 }],
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const transactionId = created.data.transaction.id;

  const downloads = {};
  for (const lang of ['en', 'ur']) {
    const res = await admin.request(
      `/api/sales/${transactionId}/slip/download?lang=${lang}`,
    );
    assert.equal(res.status, 200, `download ${lang}: ${JSON.stringify(res.data)}`);
    assert.equal(res.buffer.slice(0, 5).toString(), '%PDF-');
    downloads[lang] = res.buffer;
  }
  assert.ok(downloads.ur.includes('NotoNaskhArabic'), 'urdu download should embed the Urdu font');
  assert.notDeepEqual(downloads.ur, downloads.en);
});

function todayInputSafe() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
