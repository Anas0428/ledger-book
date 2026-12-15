import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import './helpers.js';

let validateField;
let requireStrongPassword;
let saveSetting;
let warmSettings;
let closeDb;

before(async () => {
  const { openDb, closeDb: close, ensureSchema } = await import('../src/db/database.js');
  openDb();
  await ensureSchema();
  closeDb = close;
  ({ validateField, requireStrongPassword } = await import('../src/core/validation.js'));
  ({ saveSetting, warmSettings } = await import('../src/core/settings.js'));
  await warmSettings();
});

after(async () => {
  await closeDb?.();
});

const field = (type, extra = {}) => ({ name: 'value', label: 'Value', type, ...extra });

test('required fields reject blank values', () => {
  const result = validateField(field('text', { required: true }), '   ');
  assert.equal(result.error, 'Value is required.');
});

test('values match the configured Pakistani mobile formats', () => {
  assert.equal(validateField(field('phone'), '03001234567').error, undefined);
  assert.equal(validateField(field('phone'), '0300-1234567').error, undefined);
  assert.equal(validateField(field('phone'), '+923001234567').error, undefined);
  assert.ok(validateField(field('phone'), '12345').error);
  assert.ok(validateField(field('phone'), '04001234567').error);
});

test('mobile validation follows a customised setting', async () => {
  await saveSetting('validation.mobile_regex', '^03[0-9]{9}$', 1);
  await warmSettings();
  try {
    assert.equal(validateField(field('phone'), '03001234567').error, undefined);
    assert.ok(validateField(field('phone'), '+923001234567').error);
  } finally {
    await saveSetting('validation.mobile_regex', '^(\\+?92|0)?3[0-9]{9}$', 1);
    await warmSettings();
  }
});

test('CNIC validation accepts formatted and unformatted values', () => {
  assert.equal(validateField(field('cnic'), '35202-1234567-1').error, undefined);
  assert.equal(validateField(field('cnic'), '3520212345671').error, undefined);
  assert.ok(validateField(field('cnic'), '35202-123456-1').error);
});

test('NTN validation requires 7 to 13 digits', () => {
  assert.equal(validateField(field('ntn'), '1234567').error, undefined);
  assert.equal(validateField(field('ntn'), '1234-567-8901').error, undefined);
  assert.ok(validateField(field('ntn'), '123').error);
});

test('dates must be real calendar dates', () => {
  assert.equal(validateField(field('date'), '2024-02-29').error, undefined);
  assert.ok(validateField(field('date'), '2026-02-30').error);
  assert.ok(validateField(field('date'), '14/12/2026').error);
});

test('money becomes integer minor units and enforces limits', () => {
  const result = validateField(field('money', { min: 0, max: 5000 }), '1,234.5');
  assert.equal(result.value, 123450);
  assert.ok(validateField(field('money', { max: 1000 }), '1000.01').error);
  assert.ok(validateField(field('money', { min: 1 }), '0').error);
  // Blank numeric inputs store zero so NOT NULL columns accept new records.
  assert.equal(validateField(field('money'), '').value, 0);
  assert.equal(validateField(field('percent'), null).value, 0);
});

test('quantities use three decimals so part units are preserved', () => {
  assert.equal(validateField(field('qty'), '2.125').value, 2125);
  assert.equal(validateField(field('qty'), '0').value, 0);
});

test('select fields reject values outside their options', () => {
  const select = field('select', { options: ['Merchant', 'Non Merchant'] });
  assert.equal(validateField(select, 'Merchant').value, 'Merchant');
  assert.ok(validateField(select, 'Other').error);
});

test('reference fields require positive integer ids', () => {
  assert.equal(validateField(field('ref'), '4').value, 4);
  assert.ok(validateField(field('ref'), '0').error);
  assert.ok(validateField(field('ref'), 'abc').error);
});

test('email fields reject malformed addresses', () => {
  assert.equal(validateField(field('email'), 'user@example.com').value, 'user@example.com');
  assert.ok(validateField(field('email'), 'user@example').error);
});

test('strong password policy requires length, letters and digits', () => {
  assert.equal(requireStrongPassword('Admin@12345', 8), null);
  assert.match(requireStrongPassword('short1', 8), /at least 8/);
  assert.match(requireStrongPassword('onlyletters', 8), /letter and one number/);
  assert.match(requireStrongPassword('1234567890', 8), /letter and one number/);
});
