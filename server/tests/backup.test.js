import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, createClient, todayInput } from './helpers.js';

let server;
let baseUrl;
let admin;
let manualBackup;

before(async () => {
  ({ server, baseUrl } = await startServer());
  admin = createClient(baseUrl);
  const login = await admin.login();
  assert.equal(login.status, 200);
});

after(async () => {
  await stopServer(server);
});

test('a manual backup contains the database and is logged', async () => {
  const created = await admin.request('/api/backup', { method: 'POST' });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.match(created.data.filename, /^backup-.*\.zip$/);
  assert.ok(created.data.size > 0);
  assert.equal(created.data.type, 'manual');
  manualBackup = created.data;

  const listed = await admin.request('/api/backup');
  assert.equal(listed.status, 200);
  assert.ok(listed.data.directory);
  assert.ok(listed.data.backups.some((b) => b.filename === manualBackup.filename));
  assert.ok(listed.data.logs.some((log) => log.filename === manualBackup.filename && log.status === 'success'));
});

test('restore validates the selected file name', async () => {
  const traversal = await admin.request('/api/backup/restore', {
    method: 'POST',
    body: { filename: '../ledger.db' },
  });
  assert.equal(traversal.status, 422);

  const missing = await admin.request('/api/backup/restore', {
    method: 'POST',
    body: { filename: 'missing-backup.zip' },
  });
  assert.equal(missing.status, 404);
});

test('restoring returns the database to the backup point and signs everyone out', async () => {
  const created = await admin.request('/api/customers', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      first_name: 'After',
      last_name: 'Backup',
      mobile: '03009990001',
    },
  });
  assert.equal(created.status, 201);

  const beforeRestore = await admin.request('/api/customers?q=After');
  assert.equal(beforeRestore.data.total, 1);

  const restored = await admin.request('/api/backup/restore', {
    method: 'POST',
    body: { filename: manualBackup.filename },
  });
  assert.equal(restored.status, 200, JSON.stringify(restored.data));
  assert.equal(restored.data.signed_out, true);
  assert.match(restored.data.safety_backup, /^safety-backup-/);

  const afterRestore = await admin.request('/api/auth/me');
  assert.equal(afterRestore.status, 401, 'restore must clear sessions');

  admin = createClient(baseUrl);
  assert.equal((await admin.login()).status, 200);

  const customers = await admin.request('/api/customers?q=After&include_archived=1');
  assert.equal(customers.data.total, 0, 'records created after the backup are replaced');

  const listed = await admin.request('/api/backup');
  assert.ok(listed.data.backups.some((b) => b.type === 'safety'));
  assert.ok(listed.data.backups.some((b) => b.filename === manualBackup.filename));
});

test('the restored database remains writable', async () => {
  const created = await admin.request('/api/categories', {
    method: 'POST',
    body: { title: 'Post-Restore Category', code: 'PRC' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const listed = await admin.request('/api/categories?q=Post-Restore');
  assert.equal(listed.data.total, 1);
});
