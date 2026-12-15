import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, sha256, randomToken } from '../src/core/password.js';

test('password hashes use scrypt with a unique salt', () => {
  const first = hashPassword('Admin@12345');
  const second = hashPassword('Admin@12345');
  assert.match(first, /^scrypt\$\d+\$\d+\$\d+\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.notEqual(first, second, 'identical passwords must not share a hash');
});

test('verification accepts the right password and rejects others', () => {
  const stored = hashPassword('Admin@12345');
  assert.equal(verifyPassword('Admin@12345', stored), true);
  assert.equal(verifyPassword('admin@12345', stored), false);
  assert.equal(verifyPassword('', stored), false);
  assert.equal(verifyPassword('Admin@12345', 'not-a-hash'), false);
  assert.equal(verifyPassword('Admin@12345', null), false);
});

test('tokens and digests are unpredictable and stable', () => {
  const a = randomToken();
  const b = randomToken();
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, b);
  assert.equal(sha256('session'), sha256('session'));
  assert.notEqual(sha256('session'), sha256('session2'));
});
