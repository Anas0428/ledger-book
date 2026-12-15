import test from 'node:test';
import assert from 'node:assert/strict';
import { SCALES, toMinor, fromMinor, formatMoney } from '../src/core/money.js';

test('scales cover money, quantity and percentage values', () => {
  assert.equal(SCALES.money, 100);
  assert.equal(SCALES.qty, 1000);
  assert.equal(SCALES.percent, 100);
});

test('money is converted to exact integer minor units', () => {
  assert.equal(toMinor('19.99', 'money'), 1999);
  assert.equal(toMinor(0.1 + 0.2, 'money'), 30);
  assert.equal(toMinor('1,234.56', 'money'), 123456);
  assert.equal(toMinor('0.005', 'money'), 1);
  assert.equal(toMinor('', 'money'), null);
});

test('quantities keep three decimal places', () => {
  assert.equal(toMinor('2.5', 'qty'), 2500);
  assert.equal(toMinor('0.125', 'qty'), 125);
  assert.equal(fromMinor(2500, 'qty'), 2.5);
  assert.equal(fromMinor(1235, 'qty'), 1.235);
});

test('percentages are stored as hundredths', () => {
  assert.equal(toMinor('12.5', 'percent'), 1250);
  assert.equal(fromMinor(1250, 'percent'), 12.5);
});

test('non-numeric input becomes NaN rather than a silent zero', () => {
  assert.ok(Number.isNaN(toMinor('abc', 'money')));
});

test('minor units convert back without floating-point tails', () => {
  assert.equal(fromMinor(1999, 'money'), 19.99);
  assert.equal(fromMinor(3, 'money'), 0.03);
  assert.equal(fromMinor(null, 'money'), null);
});

test('formatMoney renders the configured currency', () => {
  assert.match(formatMoney(1999, 'PKR'), /19\.99/);
  assert.match(formatMoney(1999, 'PKR'), /Rs|PKR/);
});
