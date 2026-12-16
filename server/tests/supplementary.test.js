import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, createClient, todayInput } from './helpers.js';

let server;
let baseUrl;
let admin;
let operator;
let manager;
let stockUser;
let customerId;
let supplierId;
let itemA;
let itemB;

function addDays(dateText, days) {
  const date = new Date(`${dateText}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function createUser(username, role, password = 'User@12345') {
  const created = await admin.request('/api/users', {
    method: 'POST',
    body: { username, full_name: `${role} tester`, role, password },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const client = createClient(baseUrl);
  const login = await client.login(username, password);
  assert.equal(login.status, 200, JSON.stringify(login.data));
  return client;
}

before(async () => {
  ({ server, baseUrl } = await startServer());
  admin = createClient(baseUrl);
  assert.equal((await admin.login()).status, 200);

  operator = await createUser('supp_operator', 'operator');
  manager = await createUser('supp_manager', 'manager');
  stockUser = await createUser('supp_stock', 'stock');

  const customer = await admin.request('/api/customers', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      account_title: 'Supplementary Customer',
      first_name: 'Supplementary',
      last_name: 'Customer',
      mobile: '03005550101',
      email: 'supp.customer@example.com',
      address: 'Main Market, Karachi',
    },
  });
  assert.equal(customer.status, 201, JSON.stringify(customer.data));
  customerId = customer.data.id;

  const supplier = await admin.request('/api/suppliers', {
    method: 'POST',
    body: {
      account_title: 'Supplementary Supplier',
      first_name: 'Supplementary',
      last_name: 'Supplier',
      mobile: '03005550102',
      email: 'supp.supplier@example.com',
      address: 'Wholesale Market, Lahore',
    },
  });
  assert.equal(supplier.status, 201, JSON.stringify(supplier.data));
  supplierId = supplier.data.id;

  const item1 = await admin.request('/api/items', {
    method: 'POST',
    body: {
      title: 'Supplementary Item A',
      manual_code: 'SUPP-A',
      opening_qty: 20,
      purchase_price: 80,
      sale_price: 120,
    },
  });
  assert.equal(item1.status, 201, JSON.stringify(item1.data));
  itemA = item1.data;

  const item2 = await admin.request('/api/items', {
    method: 'POST',
    body: {
      title: 'Supplementary Item B',
      manual_code: 'SUPP-B',
      opening_qty: 10,
      purchase_price: 200,
      sale_price: 300,
    },
  });
  assert.equal(item2.status, 201, JSON.stringify(item2.data));
  itemB = item2.data;
});

after(async () => {
  await stopServer(server);
});

test('new endpoints require authentication', async () => {
  const anon = createClient(baseUrl);
  for (const path of ['/api/sales', '/api/purchases', '/api/ledger', '/api/expense-mappings', '/api/accounts/tree']) {
    const res = await anon.request(path);
    assert.equal(res.status, 401, `${path} should require a session`);
  }
});

test('sales workflow generates, previews, exports, shares and versions a persisted slip PDF', async () => {
  const started = Date.now();
  const created = await admin.request('/api/sales', {
    method: 'POST',
    body: {
      party_id: customerId,
      document_date: todayInput(),
      notes: 'Deliver before noon',
      tax_total: 10,
      additional_charges: 5,
      lines: [
        { item_id: itemA.id, description: 'Item A sale line', unit: 'pcs', qty: 2, unit_price: 120, discount: 20 },
        { item_id: itemB.id, description: 'Item B sale line', unit: 'pcs', qty: 1, unit_price: 300, discount: 0 },
      ],
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 5000, `slip generation should stay under 5s (took ${elapsed}ms)`);

  const doc = created.data;
  assert.equal(doc.transaction.status, 'finalized');
  assert.match(doc.transaction.number, /^SO-\d{6}$/);
  assert.equal(doc.transaction.subtotal, 540);
  assert.equal(doc.transaction.discount_total, 20);
  assert.equal(doc.transaction.tax_total, 10);
  assert.equal(doc.transaction.additional_charges, 5);
  assert.equal(doc.transaction.total, 535);
  assert.equal(doc.lines.length, 2);
  assert.equal(doc.lines[0].line_total, 220);
  assert.equal(doc.lines[1].line_total, 300);
  assert.equal(doc.slip_error, null);

  assert.ok(doc.slip);
  assert.match(doc.slip.slip_no, /^SS-\d{6}$/);
  assert.equal(doc.slip.filename, `sales-slip-${doc.slip.slip_no}.pdf`);
  assert.match(doc.slip.filename, /^sales-slip-SS-\d{6}\.pdf$/);
  assert.equal(doc.slip.status, 'active');
  assert.equal(doc.slip.version, 1);
  assert.equal(doc.slip.template_version, 1);
  assert.ok(doc.slip.size_bytes > 1000);
  assert.equal(doc.slip.generated_by_name, 'Administrator');

  // Persisted PDF can be previewed and retrieved after a fresh request.
  const preview = await admin.request(`/api/sales/${doc.transaction.id}/slip/preview`);
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get('content-type'), /application\/pdf/);
  assert.equal(preview.buffer.subarray(0, 4).toString(), '%PDF');

  const metadata = await admin.request(`/api/sales/${doc.transaction.id}/slip`);
  assert.equal(metadata.status, 200);
  assert.equal(metadata.data.slip_no, doc.slip.slip_no);

  const download = await admin.request(`/api/sales/${doc.transaction.id}/slip/download?method=download`);
  assert.equal(download.status, 200);
  assert.equal(download.buffer.subarray(0, 4).toString(), '%PDF');
  assert.match(download.headers.get('content-disposition'), /^attachment; filename="sales-slip-SS-\d{6}\.pdf"$/);
  assert.equal(download.buffer.length, doc.slip.size_bytes);
  const originalBytes = Buffer.from(download.buffer);

  const detailAfterExport = await admin.request(`/api/sales/${doc.transaction.id}`);
  assert.equal(detailAfterExport.status, 200);
  assert.equal(detailAfterExport.data.slip.last_exported_by_name, 'Administrator');
  assert.ok(detailAfterExport.data.slip.last_exported_at);

  // Re-exporting and regenerating never duplicate the underlying transaction.
  const regenerated = await admin.request(`/api/sales/${doc.transaction.id}/slip/regenerate`, {
    method: 'POST',
    body: { reason: 'Updated template spacing' },
  });
  assert.equal(regenerated.status, 200, JSON.stringify(regenerated.data));
  assert.equal(regenerated.data.version, 2);
  assert.equal(regenerated.data.slip_no, doc.slip.slip_no);

  const salesList = await admin.request(`/api/sales?q=${doc.transaction.number}`);
  assert.equal(salesList.status, 200);
  assert.equal(salesList.data.total, 1, 'regeneration must not create another sale');

  const { getDb } = await import('../src/db/database.js');
  const revisions = await getDb()
    .prepare('SELECT * FROM slip_revisions WHERE slip_id = ? ORDER BY version')
    .all(doc.slip.id);
  assert.equal(revisions.length, 1, 'one previous slip version is retained');
  assert.ok(revisions[0].pdf_data.length > 0);
  assert.equal(revisions[0].reason, 'Updated template spacing');

  // OS/installed-app share handoff and failure are audited without false success.
  const shared = await admin.request(`/api/sales/${doc.transaction.id}/slip/share`, {
    method: 'POST',
    body: { method: 'web-share', success: true },
  });
  assert.equal(shared.status, 200);
  const shareFailed = await admin.request(`/api/sales/${doc.transaction.id}/slip/share`, {
    method: 'POST',
    body: { method: 'download-fallback', success: false, error: 'Share sheet unavailable' },
  });
  assert.equal(shareFailed.status, 200);

  const audit = await admin.request('/api/audit?entity=slips&pageSize=100');
  assert.equal(audit.status, 200);
  const actions = new Set(audit.data.rows.map((row) => row.action));
  assert.ok(actions.has('slip_generated'));
  assert.ok(actions.has('slip_exported'));
  assert.ok(actions.has('slip_regenerated'));
  assert.ok(actions.has('slip_shared'));
  assert.ok(actions.has('slip_share_failed'));

  // Ledger entries are balanced and traceable back to the sale.
  const saleEntries = detailAfterExport.data.ledger_entries;
  assert.equal(saleEntries.length, 2);
  const debit = saleEntries.find((entry) => entry.direction === 'debit');
  const credit = saleEntries.find((entry) => entry.direction === 'credit');
  assert.equal(debit.amount, 535);
  assert.equal(credit.amount, 535);
  assert.equal(debit.account_code_snapshot, '1100');
  assert.equal(credit.account_code_snapshot, '4000');
  assert.equal(debit.source_type, 'sale');
  assert.equal(debit.source_id, doc.transaction.id);

  // Re-export after regeneration returns the new persisted PDF.
  const downloadAgain = await admin.request(`/api/sales/${doc.transaction.id}/slip/download`);
  assert.equal(downloadAgain.status, 200);
  assert.equal(downloadAgain.buffer.subarray(0, 4).toString(), '%PDF');
  assert.equal(downloadAgain.buffer.length, regenerated.data.size_bytes);
  assert.ok(originalBytes.length > 0);

  // Stock was reduced by the sold quantities.
  const itemAfter = await admin.request(`/api/items/${itemA.id}`);
  assert.equal(itemAfter.data.stock_qty, 18);
});

test('purchase workflow generates a persisted purchase slip and stock/ledger postings', async () => {
  const created = await admin.request('/api/purchases', {
    method: 'POST',
    body: {
      party_id: supplierId,
      document_date: todayInput(),
      notes: 'Restock',
      tax_total: 25,
      additional_charges: 10,
      lines: [
        { item_id: itemA.id, description: 'Restock A', unit: 'pcs', qty: 5, unit_cost: 80, discount: 5 },
      ],
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const doc = created.data;
  assert.match(doc.transaction.number, /^PO-\d{6}$/);
  assert.equal(doc.transaction.subtotal, 400);
  assert.equal(doc.transaction.discount_total, 5);
  assert.equal(doc.transaction.total, 430);
  assert.match(doc.slip.slip_no, /^PS-\d{6}$/);
  assert.equal(doc.slip.filename, `purchase-slip-${doc.slip.slip_no}.pdf`);

  const pdf = await admin.request(`/api/purchases/${doc.transaction.id}/slip/download`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.buffer.subarray(0, 4).toString(), '%PDF');

  const itemAfter = await admin.request(`/api/items/${itemA.id}`);
  assert.equal(itemAfter.data.stock_qty, 23);

  const purchaseEntries = doc.ledger_entries;
  assert.equal(purchaseEntries.length, 2);
  assert.equal(purchaseEntries.find((e) => e.direction === 'debit').account_code_snapshot, '1200');
  assert.equal(purchaseEntries.find((e) => e.direction === 'credit').account_code_snapshot, '2000');

  const list = await admin.request('/api/purchases');
  assert.equal(list.status, 200);
  assert.equal(list.data.total, 1);
  assert.ok(list.data.rows[0].slip_no.startsWith('PS-'));
});

test('invalid or over-stock sales fail without creating transactions or slips', async () => {
  const before = await admin.request('/api/sales?pageSize=1');
  const bad = await admin.request('/api/sales', {
    method: 'POST',
    body: {
      party_id: customerId,
      document_date: todayInput(),
      lines: [{ item_id: itemA.id, description: 'Too many', qty: 999999, unit_price: 10 }],
    },
  });
  assert.equal(bad.status, 422);
  const after = await admin.request('/api/sales?pageSize=1');
  assert.equal(after.data.total, before.data.total);

  const validation = await admin.request('/api/sales', {
    method: 'POST',
    body: { party_id: null, document_date: 'not-a-date', lines: [] },
  });
  assert.equal(validation.status, 422);
  assert.ok(validation.data.fields.party_id);
  assert.ok(validation.data.fields.document_date);
  assert.ok(validation.data.fields.lines);
});

test('transaction cancellation reverses stock and ledger without editing history', async () => {
  const created = await admin.request('/api/sales', {
    method: 'POST',
    body: {
      party_id: customerId,
      document_date: todayInput(),
      lines: [{ item_id: itemB.id, description: 'Cancel me', unit: 'pcs', qty: 2, unit_price: 300 }],
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const saleId = created.data.transaction.id;
  const itemBeforeCancel = (await admin.request(`/api/items/${itemB.id}`)).data.stock_qty;

  // Entry-level reversal is blocked for trade entries; cancellation keeps both sides balanced.
  const saleEntry = created.data.ledger_entries.find((entry) => entry.direction === 'debit');
  const blockedReverse = await admin.request(`/api/ledger/entries/${saleEntry.id}/reverse`, {
    method: 'POST',
    body: { reason: 'Trying to bypass cancellation' },
  });
  assert.equal(blockedReverse.status, 422);

  // Operators may create but not cancel sales.
  const forbiddenCancel = await operator.request(`/api/sales/${saleId}/cancel`, {
    method: 'POST',
    body: { reason: 'Operator cannot cancel' },
  });
  assert.equal(forbiddenCancel.status, 403);

  const cancelled = await admin.request(`/api/sales/${saleId}/cancel`, {
    method: 'POST',
    body: { reason: 'Customer returned goods' },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.data));
  assert.equal(cancelled.data.transaction.status, 'cancelled');
  assert.equal(cancelled.data.transaction.cancel_reason, 'Customer returned goods');
  assert.equal(cancelled.data.transaction.cancelled_by_name, 'Administrator');
  assert.equal(cancelled.data.slip.status, 'cancelled');
  assert.equal(cancelled.data.slip.cancelled_by_name, undefined); // metadata exposes ids/timestamps
  assert.ok(cancelled.data.slip.cancelled_at);

  const entries = cancelled.data.ledger_entries;
  assert.equal(entries.length, 4);
  assert.equal(entries.filter((entry) => entry.status === 'reversed').length, 2);
  assert.equal(entries.filter((entry) => entry.reversal_of_id).length, 2);
  assert.ok(entries.filter((entry) => entry.source === 'sale_cancel').length === 2);

  const itemAfterCancel = (await admin.request(`/api/items/${itemB.id}`)).data.stock_qty;
  assert.equal(itemAfterCancel, itemBeforeCancel + 2);

  const again = await admin.request(`/api/sales/${saleId}/cancel`, {
    method: 'POST',
    body: { reason: 'Cancelled twice' },
  });
  assert.equal(again.status, 422);

  // Purchases can be cancelled by manager role; stock and ledger reverse.
  const purchase = await admin.request('/api/purchases', {
    method: 'POST',
    body: {
      party_id: supplierId,
      document_date: todayInput(),
      lines: [{ item_id: itemB.id, description: 'Purchase to cancel', qty: 1, unit_cost: 200 }],
    },
  });
  assert.equal(purchase.status, 201, JSON.stringify(purchase.data));
  const purchaseId = purchase.data.transaction.id;
  const stockAfterPurchase = (await admin.request(`/api/items/${itemB.id}`)).data.stock_qty;
  const managerCancel = await manager.request(`/api/purchases/${purchaseId}/cancel`, {
    method: 'POST',
    body: { reason: 'Wrong supplier document', transaction_date: todayInput() },
  });
  assert.equal(managerCancel.status, 200, JSON.stringify(managerCancel.data));
  assert.equal(managerCancel.data.transaction.status, 'cancelled');
  assert.equal(managerCancel.data.slip.status, 'cancelled');
  const stockAfterCancel = (await admin.request(`/api/items/${itemB.id}`)).data.stock_qty;
  assert.equal(stockAfterCancel, stockAfterPurchase - 1);
});

test('General Ledger supports account/date filters, balances, sorting, pagination, source links and exports', async () => {
  // Dedicated account with dated movements to verify opening/period/closing totals.
  const account = await admin.request('/api/accounts', {
    method: 'POST',
    body: { code: 'TSTGL1', title: 'GL Test Account', classification: 'Asset', opening_balance: 0 },
  });
  assert.equal(account.status, 201, JSON.stringify(account.data));
  const accountId = account.data.id;

  for (const movement of [
    { amount: 100, direction: 'debit', transaction_date: '2026-01-15', note: 'Opening test', source_ref: 'INV-OPEN' },
    { amount: 40, direction: 'credit', transaction_date: '2026-02-15', note: 'Payment received', source_ref: 'INV-40' },
    { amount: 25, direction: 'debit', transaction_date: '2026-02-20', note: 'Adjustment debit', source_ref: 'INV-25' },
  ]) {
    const res = await admin.request(`/api/accounts/${accountId}/movements`, { method: 'POST', body: movement });
    assert.equal(res.status, 201, JSON.stringify(res.data));
  }

  const feb = await admin.request(
    `/api/ledger?account_id=${accountId}&from=2026-02-01&to=2026-02-28&sort=date&dir=asc`,
  );
  assert.equal(feb.status, 200, JSON.stringify(feb.data));
  assert.equal(feb.data.total, 2);
  assert.equal(feb.data.totals.opening_balance, 100);
  assert.equal(feb.data.totals.debit, 25);
  assert.equal(feb.data.totals.credit, 40);
  assert.equal(feb.data.totals.closing_balance, 85);
  assert.equal(feb.data.entries[0].transaction_date, '2026-02-15');
  assert.equal(feb.data.entries[0].account_code, 'TSTGL1');
  assert.equal(feb.data.entries[0].account_name, 'GL Test Account');
  assert.equal(feb.data.entries[0].narration, 'Payment received');
  assert.equal(feb.data.entries[0].reference, 'INV-40');
  assert.equal(feb.data.entries[0].credit, 40);
  assert.equal(feb.data.entries[0].status, 'posted');
  assert.ok(feb.data.entries[0].posted_at);
  assert.equal(feb.data.entries[0].user_name, 'Administrator');
  assert.equal(feb.data.account_summaries.length, 1);
  assert.equal(feb.data.account_summaries[0].closing_balance, 85);

  const desc = await admin.request(`/api/ledger?account_id=${accountId}&from=2026-02-01&to=2026-02-28&sort=date&dir=desc`);
  assert.equal(desc.data.entries[0].transaction_date, '2026-02-20');

  const byCredit = await admin.request(`/api/ledger?account_id=${accountId}&from=2026-02-01&to=2026-02-28&sort=credit&dir=desc`);
  assert.equal(byCredit.data.entries[0].reference, 'INV-40');

  const search = await admin.request(`/api/ledger?account_id=${accountId}&q=Payment`);
  assert.equal(search.data.total, 1);
  assert.equal(search.data.entries[0].reference, 'INV-40');

  const byRange = await admin.request('/api/ledger?account_from=TSTGL1&account_to=TSTGL1&from=2026-02-01&to=2026-02-28');
  assert.equal(byRange.status, 200);
  assert.equal(byRange.data.account_summaries.length, 1);
  assert.equal(byRange.data.total, 2);

  const statusDraft = await admin.request(`/api/ledger?account_id=${accountId}&status=draft`);
  assert.equal(statusDraft.status, 200);
  assert.equal(statusDraft.data.total, 0);

  const future = await admin.request(`/api/ledger?account_id=${accountId}&from=2099-01-01`);
  assert.equal(future.data.totals.opening_balance, 85);
  assert.equal(future.data.totals.debit, 0);
  assert.equal(future.data.totals.credit, 0);
  assert.equal(future.data.totals.closing_balance, 85);

  // Pagination over multiple rows.
  const pagedAccount = await admin.request('/api/accounts', {
    method: 'POST',
    body: { code: 'TSTGL2', title: 'GL Paged Account', classification: 'Expense', opening_balance: 0 },
  });
  const pagedId = pagedAccount.data.id;
  for (let i = 1; i <= 7; i += 1) {
    const res = await admin.request(`/api/accounts/${pagedId}/movements`, {
      method: 'POST',
      body: {
        amount: i,
        direction: 'debit',
        transaction_date: `2026-03-0${i}`,
        note: `Paged movement ${i}`,
        source_ref: `PG-${i}`,
      },
    });
    assert.equal(res.status, 201);
  }
  const page1 = await admin.request(`/api/ledger?account_id=${pagedId}&sort=debit&dir=desc&page=1&pageSize=5`);
  assert.equal(page1.data.total, 7);
  assert.equal(page1.data.pages, 2);
  assert.equal(page1.data.entries.length, 5);
  assert.equal(page1.data.entries[0].debit, 7);
  assert.deepEqual(
    page1.data.entries.map((entry) => entry.debit),
    [7, 6, 5, 4, 3],
  );
  const page2 = await admin.request(`/api/ledger?account_id=${pagedId}&sort=debit&dir=desc&page=2&pageSize=5`);
  assert.equal(page2.data.entries.length, 2);
  assert.deepEqual(page2.data.entries.map((entry) => entry.debit), [2, 1]);

  // Source transaction traceability: sale entries link to the sale detail page.
  const saleList = await admin.request('/api/sales?pageSize=1');
  const saleId = saleList.data.rows[0].id;
  const saleNumber = saleList.data.rows[0].number;
  const saleLedger = await admin.request(`/api/ledger?source_type=sale&q=${encodeURIComponent(saleNumber)}`);
  assert.equal(saleLedger.status, 200);
  assert.ok(saleLedger.data.entries.length >= 2);
  const linked = saleLedger.data.entries.find((entry) => entry.source_id === saleId);
  assert.ok(linked);
  assert.equal(linked.source_route, `/sales/${saleId}`);
  assert.equal(linked.account_code, '1100');
  const sourceResponse = await admin.request(`/api/sales/${saleId}`);
  assert.equal(sourceResponse.status, 200);

  // Cancellation entries are filterable and still trace back to the sale.
  const cancelLedger = await admin.request(`/api/ledger?source_type=sale_cancel&q=${encodeURIComponent(saleNumber)}`);
  assert.equal(cancelLedger.status, 200);
  assert.ok(cancelLedger.data.entries.length >= 2);
  assert.ok(cancelLedger.data.entries.every((entry) => entry.source === 'sale_cancel'));

  // CSV and PDF exports follow the same filters.
  const csv = await admin.request(`/api/ledger/export?account_id=${accountId}&format=csv`);
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.equal(csv.headers.get('x-export-count'), '3');
  assert.match(csv.data, /Date,Account Code,Account Name,Narration,Reference,Debit,Credit/);
  assert.match(csv.data, /TSTGL1/);
  assert.match(csv.data, /Payment received/);
  assert.match(csv.data, /INV-40/);

  const pdf = await admin.request(`/api/ledger/export?account_id=${accountId}&format=pdf`);
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get('content-type'), /application\/pdf/);
  assert.equal(pdf.buffer.subarray(0, 4).toString(), '%PDF');
  assert.equal(pdf.headers.get('x-export-count'), '3');

  const badFormat = await admin.request('/api/ledger/export?format=xlsx');
  assert.equal(badFormat.status, 422);

  // Posted entries are append-only: reversal creates a new linked entry.
  const adjustment = await admin.request(`/api/accounts/${accountId}/movements`, {
    method: 'POST',
    body: {
      amount: 10,
      direction: 'debit',
      transaction_date: '2026-02-25',
      note: 'To reverse',
      source_ref: 'REV-ME',
    },
  });
  assert.equal(adjustment.status, 201);
  const beforeReverse = await admin.request(`/api/ledger?account_id=${accountId}&q=REV-ME`);
  const entryId = beforeReverse.data.entries[0].id;
  const reversed = await admin.request(`/api/ledger/entries/${entryId}/reverse`, {
    method: 'POST',
    body: { reason: 'Entered twice', transaction_date: '2026-02-26' },
  });
  assert.equal(reversed.status, 201, JSON.stringify(reversed.data));
  const afterReverse = await admin.request(`/api/ledger?account_id=${accountId}&q=REV-ME&sort=date&dir=asc`);
  assert.equal(afterReverse.data.total, 2);
  assert.equal(afterReverse.data.entries[0].status, 'reversed');
  assert.equal(afterReverse.data.entries[1].status, 'posted');
  assert.equal(afterReverse.data.entries[1].reversal_of_id, entryId);
  assert.equal(afterReverse.data.entries[1].credit, 10);
  const reverseAgain = await admin.request(`/api/ledger/entries/${entryId}/reverse`, {
    method: 'POST',
    body: { reason: 'Second reversal attempt' },
  });
  assert.equal(reverseAgain.status, 422);

  // No route allows editing a posted entry directly.
  const editAttempt = await admin.request(`/api/ledger/entries/${entryId}`, {
    method: 'PUT',
    body: { amount: 999 },
  });
  assert.equal(editAttempt.status, 404);

  // Ledger permissions: operator can view but not export or reverse; stock cannot view.
  assert.equal((await operator.request(`/api/ledger?account_id=${accountId}`)).status, 200);
  assert.equal((await operator.request(`/api/ledger/export?format=csv`)).status, 403);
  assert.equal(
    (
      await operator.request(`/api/ledger/entries/${entryId}/reverse`, {
        method: 'POST',
        body: { reason: 'Operator cannot reverse' },
      })
    ).status,
    403,
  );
  assert.equal((await stockUser.request('/api/ledger')).status, 403);
  assert.equal((await manager.request('/api/ledger/export?format=csv')).status, 200);
});

test('Chart of Accounts exposes hierarchy, validates unique codes and archives instead of deleting referenced accounts', async () => {
  const tree = await admin.request('/api/accounts/tree');
  assert.equal(tree.status, 200, JSON.stringify(tree.data));
  assert.ok(Array.isArray(tree.data.tree));
  assert.ok(tree.data.grouped.Asset.length > 0);
  assert.ok(tree.data.grouped.Income.length > 0);
  assert.ok(tree.data.grouped.Expense.length > 0);
  assert.ok(tree.data.grouped.Liability.length > 0);
  assert.ok(tree.data.grouped.Equity.length > 0);
  const inventory = tree.data.rows.find((row) => row.code === '1200');
  assert.ok(inventory);
  assert.ok(inventory.children.some((child) => child.code === '1210'));

  const parent = await admin.request('/api/accounts', {
    method: 'POST',
    body: { code: 'TSTCOA1', title: 'COA Test Parent', classification: 'Expense', is_expense: true },
  });
  assert.equal(parent.status, 201, JSON.stringify(parent.data));
  const child = await admin.request('/api/accounts', {
    method: 'POST',
    body: {
      code: 'TSTCOA2',
      title: 'COA Test Child',
      classification: 'Expense',
      is_expense: true,
      parent_id: parent.data.id,
    },
  });
  assert.equal(child.status, 201, JSON.stringify(child.data));
  assert.equal(child.data.parent_id, parent.data.id);
  assert.equal(child.data.parent_id_label, 'COA Test Parent');

  const updatedTree = await admin.request('/api/accounts/tree');
  const parentNode = updatedTree.data.rows.find((row) => row.id === parent.data.id);
  assert.ok(parentNode.children.some((node) => node.id === child.data.id));

  const duplicateCode = await admin.request('/api/accounts', {
    method: 'POST',
    body: { code: 'tstcoa1', title: 'Duplicate code', classification: 'Expense' },
  });
  assert.equal(duplicateCode.status, 409, JSON.stringify(duplicateCode.data));
  assert.ok(duplicateCode.data.fields.code);

  const selfParent = await admin.request(`/api/accounts/${parent.data.id}`, {
    method: 'PUT',
    body: { parent_id: parent.data.id },
  });
  assert.equal(selfParent.status, 422);

  const cycle = await admin.request(`/api/accounts/${parent.data.id}`, {
    method: 'PUT',
    body: { parent_id: child.data.id },
  });
  assert.equal(cycle.status, 422);

  const operatorCreate = await operator.request('/api/accounts', {
    method: 'POST',
    body: { code: 'TSTCOA3', title: 'Operator account', classification: 'Expense' },
  });
  assert.equal(operatorCreate.status, 403);

  // Archive an account that has posted ledger entries; history must be preserved.
  const ledgerAccounts = await admin.request('/api/ledger/accounts');
  assert.equal(ledgerAccounts.status, 200);
  const withEntries = updatedTree.data.rows.find((row) => row.ledger_entry_count > 0 && row.active);
  assert.ok(withEntries);
  const activityBefore = await admin.request(`/api/accounts/${withEntries.id}/ledger`);
  assert.equal(activityBefore.status, 200);
  const movementCountBefore = activityBefore.data.total;

  const archived = await admin.request(`/api/accounts/${withEntries.id}`, { method: 'DELETE' });
  assert.equal(archived.status, 200, JSON.stringify(archived.data));
  assert.equal(archived.data.active, false);

  const hiddenTree = await admin.request('/api/accounts/tree');
  assert.ok(!hiddenTree.data.rows.some((row) => row.id === withEntries.id));
  const fullTree = await admin.request('/api/accounts/tree?include_archived=1');
  const archivedNode = fullTree.data.rows.find((row) => row.id === withEntries.id);
  assert.ok(archivedNode);
  assert.equal(archivedNode.active, false);
  assert.ok(archivedNode.ledger_entry_count > 0);

  const activityAfter = await admin.request(`/api/accounts/${withEntries.id}/ledger`);
  assert.equal(activityAfter.status, 200);
  assert.equal(activityAfter.data.account.active, false);
  assert.equal(activityAfter.data.total, movementCountBefore, 'historical entries remain readable');

  const postToArchived = await admin.request(`/api/accounts/${withEntries.id}/movements`, {
    method: 'POST',
    body: { amount: 5, direction: 'debit' },
  });
  assert.equal(postToArchived.status, 422);

  const restored = await admin.request(`/api/accounts/${withEntries.id}/restore`, { method: 'POST' });
  assert.equal(restored.status, 200);
  assert.equal(restored.data.active, true);
});

test('Expense Accounts Management validates COA mappings, blocks duplicates and supports row actions', async () => {
  const listed = await admin.request('/api/expense-mappings');
  assert.equal(listed.status, 200, JSON.stringify(listed.data));
  assert.ok(listed.data.rows.length >= 5);
  assert.ok(listed.data.rows.every((row) => row.account_code && row.account_name));
  assert.ok(listed.data.expense_types.includes('Rent'));
  assert.ok(listed.data.accounts.some((account) => account.code === '5900' && account.title === 'Miscellaneous Expense'));
  assert.ok(listed.data.accounts.every((account) => account.title && account.id));

  // Operator can read mappings (accounts.read) but not create them (accounts.write).
  assert.equal((await operator.request('/api/expense-mappings')).status, 200);
  const denied = await operator.request('/api/expense-mappings', {
    method: 'POST',
    body: { expense_type: 'Denied Expense', account_code: '5900' },
  });
  assert.equal(denied.status, 403);

  const created = await admin.request('/api/expense-mappings', {
    method: 'POST',
    body: { expense_type: 'Software Subscriptions', account_code: '5900' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.expense_type, 'Software Subscriptions');
  assert.equal(created.data.account_code, '5900');
  assert.equal(created.data.account_name, 'Miscellaneous Expense');
  assert.equal(created.data.active, true);
  const mappingId = created.data.id;

  const duplicate = await admin.request('/api/expense-mappings', {
    method: 'POST',
    body: { expense_type: 'software subscriptions', account: 'Miscellaneous Expense' },
  });
  assert.equal(duplicate.status, 409, JSON.stringify(duplicate.data));
  assert.ok(duplicate.data.fields.account_id);

  const duplicateNonAdmin = await operator.request('/api/expense-mappings', {
    method: 'POST',
    body: { expense_type: 'Software Subscriptions', account_code: '5900', allow_duplicate: true },
  });
  // Operator lacks accounts.write so it is rejected before duplicate handling.
  assert.equal(duplicateNonAdmin.status, 403);

  const adminDuplicate = await admin.request('/api/expense-mappings', {
    method: 'POST',
    body: { expense_type: 'Software Subscriptions', account_code: '5900', allow_duplicate: true },
  });
  assert.equal(adminDuplicate.status, 201, JSON.stringify(adminDuplicate.data));
  const withDupes = await admin.request('/api/expense-mappings?include_archived=1');
  assert.ok(withDupes.data.rows.filter((row) => row.expense_type === 'Software Subscriptions').length >= 2);

  const nonExpense = await admin.request('/api/expense-mappings', {
    method: 'POST',
    body: { expense_type: 'Bad Mapping', account_code: '1000' },
  });
  assert.equal(nonExpense.status, 422);
  assert.ok(nonExpense.data.fields.account_id);

  const missingAccount = await admin.request('/api/expense-mappings', {
    method: 'POST',
    body: { expense_type: 'Bad Mapping 2', account_code: 'DOES-NOT-EXIST' },
  });
  assert.equal(missingAccount.status, 422);

  const missingType = await admin.request('/api/expense-mappings', {
    method: 'POST',
    body: { expense_type: '   ', account_code: '5900' },
  });
  assert.equal(missingType.status, 422);
  assert.ok(missingType.data.fields.expense_type);

  const tempAccount = await admin.request('/api/accounts', {
    method: 'POST',
    body: { code: 'TMPEXP1', title: 'Temp Expense Account', classification: 'Expense', is_expense: true },
  });
  assert.equal(tempAccount.status, 201);
  await admin.request(`/api/accounts/${tempAccount.data.id}`, { method: 'DELETE' });
  const archivedAccountMap = await admin.request('/api/expense-mappings', {
    method: 'POST',
    body: { expense_type: 'Archived Account Expense', account_code: 'TMPEXP1' },
  });
  assert.equal(archivedAccountMap.status, 422);
  await admin.request(`/api/accounts/${tempAccount.data.id}/restore`, { method: 'POST' });

  const updated = await admin.request(`/api/expense-mappings/${mappingId}`, {
    method: 'PUT',
    body: { expense_type: 'Software Subscriptions', account_code: '5800' },
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.data));
  assert.equal(updated.data.account_code, '5800');
  assert.equal(updated.data.account_name, 'Bank Charges');

  const archived = await admin.request(`/api/expense-mappings/${mappingId}`, { method: 'DELETE' });
  assert.equal(archived.status, 200);
  assert.equal(archived.data.active, false);
  const activeList = await admin.request('/api/expense-mappings');
  assert.ok(!activeList.data.rows.some((row) => row.id === mappingId));
  const archivedList = await admin.request('/api/expense-mappings?include_archived=1');
  assert.ok(archivedList.data.rows.some((row) => row.id === mappingId && row.active === false));

  const restored = await admin.request(`/api/expense-mappings/${mappingId}/restore`, { method: 'POST' });
  assert.equal(restored.status, 200);
  assert.equal(restored.data.active, true);
});

test('slip endpoints and workflow permissions enforce role boundaries', async () => {
  const sales = await admin.request('/api/sales');
  const saleId = sales.data.rows[0].id;

  // Operator has sales/slip permissions; stock role has none.
  assert.equal((await operator.request('/api/sales')).status, 200);
  assert.equal((await operator.request(`/api/sales/${saleId}/slip/download`)).status, 200);
  assert.equal((await operator.request('/api/purchases')).status, 200);
  assert.equal((await stockUser.request('/api/sales')).status, 403);
  assert.equal((await stockUser.request('/api/purchases')).status, 403);
  assert.equal((await stockUser.request(`/api/sales/${saleId}/slip/download`)).status, 403);
  assert.equal((await stockUser.request(`/api/sales/${saleId}/slip/preview`)).status, 403);

  // Share endpoint requires an existing saved slip and slips.export.
  const missing = await admin.request('/api/sales/999999/slip/share', {
    method: 'POST',
    body: { method: 'web-share', success: true },
  });
  assert.equal(missing.status, 404);
});

test('backup and restore preserve slip PDFs, revisions and regeneration data', async () => {
  // Create a fresh sale, regenerate its slip to produce a revision, then back up.
  const created = await admin.request('/api/sales', {
    method: 'POST',
    body: {
      party_id: customerId,
      document_date: todayInput(),
      lines: [{ item_id: itemB.id, description: 'Backup sale item', unit: 'pcs', qty: 1, unit_price: 300 }],
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const saleId = created.data.transaction.id;
  const slipId = created.data.slip.id;
  const firstRegen = await admin.request(`/api/sales/${saleId}/slip/regenerate`, {
    method: 'POST',
    body: { reason: 'Backup revision check' },
  });
  assert.equal(firstRegen.status, 200);

  // Create a parent/child account hierarchy in reverse id order so restore must
  // defer self-references instead of inserting a child before its parent.
  const backupChild = await admin.request('/api/accounts', {
    method: 'POST',
    body: { code: 'BKCHILD', title: 'Backup Child Account', classification: 'Expense', is_expense: true },
  });
  assert.equal(backupChild.status, 201, JSON.stringify(backupChild.data));
  const backupParent = await admin.request('/api/accounts', {
    method: 'POST',
    body: { code: 'BKPARENT', title: 'Backup Parent Account', classification: 'Expense', is_expense: true },
  });
  assert.equal(backupParent.status, 201, JSON.stringify(backupParent.data));
  const linked = await admin.request(`/api/accounts/${backupChild.data.id}`, {
    method: 'PUT',
    body: { parent_id: backupParent.data.id },
  });
  assert.equal(linked.status, 200, JSON.stringify(linked.data));

  const beforePdf = await admin.request(`/api/sales/${saleId}/slip/download`);
  assert.equal(beforePdf.status, 200);
  const beforeBytes = Buffer.from(beforePdf.buffer);

  const backup = await admin.request('/api/backup', { method: 'POST' });
  assert.equal(backup.status, 201, JSON.stringify(backup.data));
  const backupFilename = backup.data.filename;

  // Mutate after backup: cancel the sale and create another expense mapping.
  const cancelled = await admin.request(`/api/sales/${saleId}/cancel`, {
    method: 'POST',
    body: { reason: 'After backup mutation' },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.data));
  const mapping = await admin.request('/api/expense-mappings', {
    method: 'POST',
    body: { expense_type: 'Post Backup Expense', account_code: '5900' },
  });
  assert.equal(mapping.status, 201);

  const restored = await admin.request('/api/backup/restore', {
    method: 'POST',
    body: { filename: backupFilename },
  });
  assert.equal(restored.status, 200, JSON.stringify(restored.data));
  assert.equal(restored.data.signed_out, true);

  admin = createClient(baseUrl);
  assert.equal((await admin.login()).status, 200);
  operator = createClient(baseUrl);
  assert.equal((await operator.login('supp_operator', 'User@12345')).status, 200);

  const afterSale = await admin.request(`/api/sales/${saleId}`);
  assert.equal(afterSale.status, 200, JSON.stringify(afterSale.data));
  assert.equal(afterSale.data.transaction.status, 'finalized');
  assert.equal(afterSale.data.slip.status, 'active');
  assert.equal(afterSale.data.slip.version, 2);
  assert.equal(afterSale.data.slip.filename, `sales-slip-${afterSale.data.slip.slip_no}.pdf`);

  const afterPdf = await admin.request(`/api/sales/${saleId}/slip/download`);
  assert.equal(afterPdf.status, 200);
  assert.equal(afterPdf.buffer.subarray(0, 4).toString(), '%PDF');
  assert.ok(afterPdf.buffer.length > 1000);

  const { getDb } = await import('../src/db/database.js');
  const revisions = await getDb().prepare('SELECT * FROM slip_revisions WHERE slip_id = ?').all(slipId);
  assert.equal(revisions.length, 1, 'slip revision retained through backup/restore');
  assert.ok(revisions[0].pdf_data.length > 0);
  assert.ok(revisions[0].reason);
  const slipRow = await getDb().prepare('SELECT pdf_data, template_version, generated_by FROM slips WHERE id = ?').get(slipId);
  assert.ok(slipRow.pdf_data.length > 0);
  assert.equal(slipRow.template_version, 1);
  assert.ok(slipRow.generated_by);

  const backupTree = await admin.request('/api/accounts/tree?include_archived=1');
  assert.equal(backupTree.status, 200);
  const restoredChild = backupTree.data.rows.find((row) => row.code === 'BKCHILD');
  assert.ok(restoredChild);
  assert.equal(restoredChild.parent_id, backupParent.data.id);
  assert.ok(restoredChild.children.length === 0);
  const restoredParent = backupTree.data.rows.find((row) => row.code === 'BKPARENT');
  assert.ok(restoredParent.children.some((node) => node.code === 'BKCHILD'));

  // The post-backup mutation was rolled back by the restore.
  const postBackupMappings = await admin.request('/api/expense-mappings?include_archived=1');
  assert.ok(!postBackupMappings.data.rows.some((row) => row.expense_type === 'Post Backup Expense'));

  // Restored database remains writable with slips/revisions intact.
  const newSale = await admin.request('/api/sales', {
    method: 'POST',
    body: {
      party_id: customerId,
      document_date: todayInput(),
      lines: [{ item_id: itemB.id, description: 'After restore', unit: 'pcs', qty: 1, unit_price: 300 }],
    },
  });
  assert.equal(newSale.status, 201, JSON.stringify(newSale.data));
  assert.ok(newSale.data.slip);
  assert.ok(beforeBytes.length > 0);
});
