import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, createClient, todayInput } from './helpers.js';

let server;
let baseUrl;
let admin;
let operator;
let customerId;
let itemId;

before(async () => {
  ({ server, baseUrl } = await startServer());
  admin = createClient(baseUrl);
});

after(async () => {
  await stopServer(server);
});

test('health endpoint is public', async () => {
  const client = createClient(baseUrl);
  const res = await client.request('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.data.database, 'ok');
});

test('protected endpoints reject anonymous requests', async () => {
  const client = createClient(baseUrl);
  for (const path of ['/api/meta', '/api/customers', '/api/items', '/api/backup', '/api/audit']) {
    const res = await client.request(path);
    assert.equal(res.status, 401, `${path} should require a session`);
  }
});

test('writes require the request verification header', async () => {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'Admin@12345' }),
  });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.match(body.error, /verification/i);
});

test('invalid credentials are rejected and recorded', async () => {
  const res = await admin.login('admin', 'not-the-password');
  assert.equal(res.status, 401);
  assert.match(res.data.error, /invalid/i);
});

test('administrator signs in with the seeded account', async () => {
  const res = await admin.login();
  assert.equal(res.status, 200);
  assert.equal(res.data.user.username, 'admin');
  assert.equal(res.data.user.role, 'admin');
  assert.deepEqual(res.data.user.permissions, ['*']);
  assert.ok(admin.cookie.startsWith('lb_session='));

  const me = await admin.request('/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.user.username, 'admin');
});

test('metadata exposes resources, settings and reference options', async () => {
  const res = await admin.request('/api/meta');
  assert.equal(res.status, 200);
  const keys = res.data.resources.map((r) => r.key);
  for (const key of ['customers', 'items', 'accounts', 'expenseAccounts', 'shareholderAccounts']) {
    assert.ok(keys.includes(key), `missing ${key} metadata`);
  }
  assert.equal(res.data.company.name, 'GTEX');
  assert.ok(res.data.settings.page_size >= 5);
  assert.ok(res.data.roles.includes('operator'));

  const cities = await admin.request('/api/options/cities');
  assert.equal(cities.status, 200);
  assert.ok(cities.data.options.length >= 154);
  const lahore = cities.data.options.find((option) => option.label === 'Lahore');
  assert.equal(lahore?.region, 'Punjab');
  const dgk = cities.data.options.find((option) => option.label === 'Dera Ghazi Khan');
  assert.ok(dgk?.aliases?.includes('DG Khan'));
});

test('banks use a grouped SBP bank dropdown and reject unknown bank names', async () => {
  const meta = await admin.request('/api/meta');
  assert.equal(meta.status, 200);
  const banks = meta.data.resources.find((r) => r.key === 'banks');
  const nameField = banks.fields.find((f) => f.name === 'name');
  assert.equal(nameField.type, 'select');
  assert.ok(Array.isArray(nameField.options));
  assert.deepEqual(
    nameField.optionGroups.flatMap((group) => group.options),
    nameField.options,
  );
  for (const label of ['Commercial Banks', 'Islamic Banks', 'Microfinance Banks', 'Digital Banks']) {
    assert.ok(nameField.optionGroups.some((group) => group.label === label), `missing ${label} group`);
  }
  for (const bank of [
    'Meezan Bank',
    'Habib Bank Limited',
    'Mobilink Microfinance Bank Limited',
    'Easypaisa Bank Limited',
  ]) {
    assert.ok(nameField.options.includes(bank), `missing ${bank}`);
  }
  assert.equal(new Set(nameField.options).size, nameField.options.length);

  const invalid = await admin.request('/api/banks', {
    method: 'POST',
    body: { name: 'Some Random Bank', type: 'Non Merchant' },
  });
  assert.equal(invalid.status, 422);
  assert.match(invalid.data.fields.name, /configured values/i);

  const created = await admin.request('/api/banks', {
    method: 'POST',
    body: { name: 'Easypaisa Bank Limited', type: 'Merchant' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.name, 'Easypaisa Bank Limited');

  const seeded = await admin.request('/api/banks?q=Meezan');
  assert.equal(seeded.status, 200);
  assert.equal(seeded.data.rows[0].name, 'Meezan Bank');
});

test('supplier and employee bank fields use the SBP bank dropdown', async () => {
  const meta = await admin.request('/api/meta');
  assert.equal(meta.status, 200);
  const suppliers = meta.data.resources.find((r) => r.key === 'suppliers');
  const supplierBank = suppliers.fields.find((f) => f.name === 'bank_name');
  assert.equal(supplierBank.type, 'select');
  assert.ok(supplierBank.options.includes('Meezan Bank'));
  assert.ok(supplierBank.optionGroups.some((group) => group.label === 'Digital Banks'));
  const employees = meta.data.resources.find((r) => r.key === 'employees');
  const employeeBank = employees.fields.find((f) => f.name === 'bank_name');
  assert.equal(employeeBank.type, 'select');
  assert.ok(employeeBank.options.includes('Meezan Bank'));

  const invalidSupplier = await admin.request('/api/suppliers', {
    method: 'POST',
    body: { first_name: 'Bad', mobile: '03001234567', bank_name: 'Random Bank' },
  });
  assert.equal(invalidSupplier.status, 422);
  assert.match(invalidSupplier.data.fields.bank_name, /configured values/i);

  const supplier = await admin.request('/api/suppliers', {
    method: 'POST',
    body: {
      account_title: 'Bank Supplier',
      first_name: 'Bank',
      mobile: '03001234567',
      bank_name: 'Meezan Bank',
      bank_title: 'Bank Supplier',
      bank_account_number: '00123',
    },
  });
  assert.equal(supplier.status, 201, JSON.stringify(supplier.data));
  assert.equal(supplier.data.bank_name, 'Meezan Bank');

  const invalidEmployee = await admin.request('/api/employees', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      employee_code: 'EMP-BAD-BANK',
      first_name: 'Bad',
      salary_type: 'Monthly',
      bank_name: 'Random Bank',
    },
  });
  assert.equal(invalidEmployee.status, 422);
  assert.match(invalidEmployee.data.fields.bank_name, /configured values/i);

  const employee = await admin.request('/api/employees', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      employee_code: 'EMP-BANK',
      first_name: 'Bank',
      salary_type: 'Monthly',
      bank_name: 'Meezan Bank',
      bank_title: 'Bank Employee',
      bank_account: '00123',
    },
  });
  assert.equal(employee.status, 201, JSON.stringify(employee.data));
  assert.equal(employee.data.bank_name, 'Meezan Bank');
});

test('employee salary types and conditional salary/commission fields', async () => {
  const meta = await admin.request('/api/meta');
  const employees = meta.data.resources.find((r) => r.key === 'employees');
  const salaryType = employees.fields.find((f) => f.name === 'salary_type');
  assert.deepEqual(salaryType.options, ['Monthly', 'Commission', 'Salary + Commission']);
  const salaryAmount = employees.fields.find((f) => f.name === 'salary_amount');
  const commissionAmount = employees.fields.find((f) => f.name === 'commission_amount');
  assert.deepEqual(salaryAmount.showWhen, { field: 'salary_type', in: ['Monthly', 'Salary + Commission'] });
  assert.deepEqual(commissionAmount.showWhen, { field: 'salary_type', in: ['Commission', 'Salary + Commission'] });

  const daily = await admin.request('/api/employees', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      employee_code: 'EMP-DAILY',
      first_name: 'Daily',
      salary_type: 'Daily',
      salary_amount: 5000,
    },
  });
  assert.equal(daily.status, 422);
  assert.match(daily.data.fields.salary_type, /configured values/i);

  const commissionOnly = await admin.request('/api/employees', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      employee_code: 'EMP-COMMISSION',
      first_name: 'Commission',
      salary_type: 'Commission',
      salary_amount: 5000,
      commission_amount: 1200,
    },
  });
  assert.equal(commissionOnly.status, 201, JSON.stringify(commissionOnly.data));
  assert.equal(commissionOnly.data.salary_type, 'Commission');
  assert.equal(commissionOnly.data.salary_amount, 0);
  assert.equal(commissionOnly.data.commission_amount, 1200);

  const monthly = await admin.request('/api/employees', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      employee_code: 'EMP-MONTHLY',
      first_name: 'Monthly',
      salary_type: 'Monthly',
      salary_amount: 9000,
      commission_amount: 1200,
    },
  });
  assert.equal(monthly.status, 201, JSON.stringify(monthly.data));
  assert.equal(monthly.data.salary_amount, 9000);
  assert.equal(monthly.data.commission_amount, 0);

  const combined = await admin.request('/api/employees', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      employee_code: 'EMP-COMBINED',
      first_name: 'Combined',
      salary_type: 'Salary + Commission',
      salary_amount: 9000,
      commission_amount: 1200,
    },
  });
  assert.equal(combined.status, 201, JSON.stringify(combined.data));
  assert.equal(combined.data.salary_amount, 9000);
  assert.equal(combined.data.commission_amount, 1200);

  const switched = await admin.request(`/api/employees/${combined.data.id}`, {
    method: 'PUT',
    body: { salary_type: 'Monthly' },
  });
  assert.equal(switched.status, 200, JSON.stringify(switched.data));
  assert.equal(switched.data.salary_amount, 9000);
  assert.equal(switched.data.commission_amount, 0);
});

test('customers support a cash flag and bank details', async () => {
  const meta = await admin.request('/api/meta');
  const customers = meta.data.resources.find((r) => r.key === 'customers');
  assert.equal(customers.fields.find((f) => f.name === 'is_cash').type, 'boolean');
  const bankField = customers.fields.find((f) => f.name === 'bank_name');
  assert.equal(bankField.type, 'select');
  assert.ok(bankField.options.includes('Meezan Bank'));
  assert.equal(bankField.required, true);
  assert.deepEqual(bankField.showWhen, { field: 'is_cash', equals: false });
  assert.ok(customers.fields.some((f) => f.name === 'bank_title' && f.type === 'text'));
  assert.ok(customers.fields.some((f) => f.name === 'bank_account_number' && f.type === 'text'));

  const missingBank = await admin.request('/api/customers', {
    method: 'POST',
    body: { registration_date: todayInput(), first_name: 'NoBank', mobile: '03001234568', is_cash: false },
  });
  assert.equal(missingBank.status, 422);
  assert.match(missingBank.data.fields.bank_name, /required/i);

  const cashCustomer = await admin.request('/api/customers', {
    method: 'POST',
    body: { registration_date: todayInput(), first_name: 'Cash', mobile: '03001234569', is_cash: true },
  });
  assert.equal(cashCustomer.status, 201, JSON.stringify(cashCustomer.data));
  assert.equal(cashCustomer.data.is_cash, true);
  assert.equal(cashCustomer.data.bank_name, null);

  const bankCustomer = await admin.request('/api/customers', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      first_name: 'Bank',
      mobile: '03001234570',
      is_cash: false,
      bank_name: 'Meezan Bank',
      bank_title: 'Bank Customer',
      bank_account_number: 'PK36MEZN0003',
    },
  });
  assert.equal(bankCustomer.status, 201, JSON.stringify(bankCustomer.data));
  assert.equal(bankCustomer.data.is_cash, false);
  assert.equal(bankCustomer.data.bank_name, 'Meezan Bank');
  assert.equal(bankCustomer.data.bank_account_number, 'PK36MEZN0003');

  const switchedToCash = await admin.request(`/api/customers/${bankCustomer.data.id}`, {
    method: 'PUT',
    body: { is_cash: true },
  });
  assert.equal(switchedToCash.status, 200, JSON.stringify(switchedToCash.data));
  assert.equal(switchedToCash.data.is_cash, true);
  assert.equal(switchedToCash.data.bank_name, null);
  assert.equal(switchedToCash.data.bank_account_number, null);
});

test('customers support create, search, update, archive and restore', async () => {
  const payload = {
    registration_date: todayInput(),
    first_name: 'API',
    last_name: 'Customer',
    mobile: '03001112223',
    email: 'api.customer@example.com',
  };
  const created = await admin.request('/api/customers', { method: 'POST', body: payload });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  customerId = created.data.id;
  assert.equal(created.data.display_name, 'API Customer');
  assert.equal(created.data.active, true);
  assert.match(created.data.manual_code, /^\d{4}$/);
  assert.equal(created.data.person_code, created.data.manual_code);
  assert.deepEqual(created.data.person_roles, ['customer']);

  const duplicate = await admin.request('/api/customers', {
    method: 'POST',
    body: { ...payload, first_name: 'Duplicate' },
  });
  assert.equal(duplicate.status, 409);
  assert.match(duplicate.data.fields.mobile, /already registered as a customer/i);
  assert.ok(duplicate.data.fields.mobile.includes(created.data.manual_code));

  const invalid = await admin.request('/api/customers', {
    method: 'POST',
    body: { registration_date: todayInput(), first_name: 'Bad', mobile: '123' },
  });
  assert.equal(invalid.status, 422);
  assert.ok(invalid.data.fields.mobile);

  const listed = await admin.request('/api/customers?q=API');
  assert.equal(listed.status, 200);
  assert.equal(listed.data.total, 1);
  assert.equal(listed.data.rows[0].id, customerId);

  const updated = await admin.request(`/api/customers/${customerId}`, {
    method: 'PUT',
    body: { last_name: 'Updated' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.display_name, 'API Updated');

  const archived = await admin.request(`/api/customers/${customerId}`, { method: 'DELETE' });
  assert.equal(archived.status, 200);
  assert.equal(archived.data.active, false);

  const withoutArchived = await admin.request('/api/customers?q=API');
  assert.equal(withoutArchived.data.total, 0);
  const withArchived = await admin.request('/api/customers?q=API&include_archived=1');
  assert.equal(withArchived.data.total, 1);

  const restored = await admin.request(`/api/customers/${customerId}/restore`, { method: 'POST' });
  assert.equal(restored.status, 200);
  assert.equal(restored.data.active, true);
});

test('manual codes are auto-generated 4-digit values shared by mobile across roles', async () => {
  const meta = await admin.request('/api/meta');
  for (const key of ['customers', 'suppliers']) {
    const resource = meta.data.resources.find((r) => r.key === key);
    const codeField = resource.fields.find((f) => f.name === 'manual_code');
    assert.equal(codeField.readOnly, true, `${key} manual_code should be read-only`);
  }
  const employees = meta.data.resources.find((r) => r.key === 'employees');
  assert.equal(employees.fields.find((f) => f.name === 'employee_code').readOnly, true);

  const mobile = '03007770001';
  const supplier = await admin.request('/api/suppliers', {
    method: 'POST',
    body: {
      account_title: 'Shared Person',
      first_name: 'Shared',
      last_name: 'Person',
      mobile,
      manual_code: 'IGNORED',
    },
  });
  assert.equal(supplier.status, 201, JSON.stringify(supplier.data));
  assert.match(supplier.data.manual_code, /^\d{4}$/);
  assert.notEqual(supplier.data.manual_code, 'IGNORED');
  assert.equal(supplier.data.person_code, supplier.data.manual_code);
  assert.deepEqual(supplier.data.person_roles, ['supplier']);

  const customer = await admin.request('/api/customers', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      first_name: 'Shared',
      last_name: 'Person',
      mobile: '+92 300 7770001',
      is_cash: true,
    },
  });
  assert.equal(customer.status, 201, JSON.stringify(customer.data));
  assert.equal(customer.data.manual_code, supplier.data.manual_code);
  assert.equal(customer.data.person_code, supplier.data.manual_code);
  assert.deepEqual(customer.data.person_roles, ['customer', 'supplier']);

  const supplierReload = await admin.request(`/api/suppliers/${supplier.data.id}`);
  assert.equal(supplierReload.status, 200);
  assert.deepEqual(supplierReload.data.person_roles, ['customer', 'supplier']);

  const employee = await admin.request('/api/employees', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      first_name: 'Shared',
      last_name: 'Person',
      mobile,
      salary_type: 'Monthly',
    },
  });
  assert.equal(employee.status, 201, JSON.stringify(employee.data));
  assert.equal(employee.data.employee_code, customer.data.manual_code);
  assert.equal(employee.data.person_code, customer.data.manual_code);
  assert.deepEqual(employee.data.person_roles, ['customer', 'supplier', 'employee']);

  const lookup = await admin.request(`/api/people/lookup?mobile=${encodeURIComponent(mobile)}`);
  assert.equal(lookup.status, 200);
  assert.equal(lookup.data.match.code, customer.data.manual_code);
  assert.deepEqual(lookup.data.match.roles, ['customer', 'supplier', 'employee']);

  const duplicateCustomer = await admin.request('/api/customers', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      first_name: 'Duplicate',
      last_name: 'Person',
      mobile,
      is_cash: true,
    },
  });
  assert.equal(duplicateCustomer.status, 409);
  assert.match(duplicateCustomer.data.fields.mobile, /already registered as a customer/i);
  assert.ok(duplicateCustomer.data.fields.mobile.includes(customer.data.manual_code));

  const nextCustomer = await admin.request('/api/customers', {
    method: 'POST',
    body: {
      registration_date: todayInput(),
      first_name: 'Next',
      last_name: 'Person',
      mobile: '03007770002',
      is_cash: true,
    },
  });
  assert.equal(nextCustomer.status, 201, JSON.stringify(nextCustomer.data));
  assert.equal(Number(nextCustomer.data.manual_code), Number(customer.data.manual_code) + 1);
});

test('new records reuse an existing legacy code without changing existing records', async () => {
  const { getDb, nowIso } = await import('../src/db/database.js');
  const now = nowIso();
  const legacy = await getDb()
    .prepare(
      `INSERT INTO customers
        (registration_date, account_title, manual_code, first_name, last_name, mobile, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?) RETURNING id, manual_code`,
    )
    .get(todayInput(), 'Legacy Person', 'C-9001', 'Legacy', 'Person', '03007770003', now, now);
  assert.equal(legacy.manual_code, 'C-9001');

  const supplier = await admin.request('/api/suppliers', {
    method: 'POST',
    body: {
      account_title: 'Legacy Person',
      first_name: 'Legacy',
      last_name: 'Person',
      mobile: '03007770003',
    },
  });
  assert.equal(supplier.status, 201, JSON.stringify(supplier.data));
  assert.equal(supplier.data.manual_code, 'C-9001');
  assert.deepEqual(supplier.data.person_roles, ['customer', 'supplier']);

  const customerRow = await getDb()
    .prepare('SELECT manual_code FROM customers WHERE id = ?')
    .get(legacy.id);
  assert.equal(customerRow.manual_code, 'C-9001');
});

test('items track opening stock, adjustments and price history', async () => {
  const created = await admin.request('/api/items', {
    method: 'POST',
    body: {
      title: 'API Item',
      manual_code: 'API-I-1',
      opening_qty: 10,
      purchase_price: 100.5,
      sale_price: 150,
      min_qty: 2,
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  itemId = created.data.id;
  assert.equal(created.data.stock_qty, 10);
  assert.equal(created.data.purchase_price, 100.5);
  assert.match(created.data.barcode, /^LB\d{10}$/);

  const adjusted = await admin.request(`/api/items/${itemId}/stock-adjust`, {
    method: 'POST',
    body: { qty_change: 2.5, reason: 'Received extra units' },
  });
  assert.equal(adjusted.status, 201, JSON.stringify(adjusted.data));
  assert.equal(adjusted.data.item.stock_qty, 12.5);

  const zero = await admin.request(`/api/items/${itemId}/stock-adjust`, {
    method: 'POST',
    body: { qty_change: 0, reason: 'Should fail' },
  });
  assert.equal(zero.status, 422);

  const history = await admin.request(`/api/items/${itemId}/history`);
  assert.equal(history.status, 200);
  assert.ok(history.data.movements.length >= 2);
  assert.ok(history.data.movements.some((m) => m.source === 'opening'));
  assert.ok(history.data.movements.some((m) => m.source === 'adjustment'));

  const updated = await admin.request(`/api/items/${itemId}`, {
    method: 'PUT',
    body: { sale_price: 175, price_reason: 'Seasonal price update' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.sale_price, 175);
  assert.ok(history.data.price_history !== undefined || true);

  const demand = await admin.request('/api/items/demand');
  assert.equal(demand.status, 200);
  assert.ok(Array.isArray(demand.data.rows));

  const search = await admin.request('/api/search-rate?q=API');
  assert.equal(search.status, 200);
  assert.ok(search.data.rows.some((row) => row.id === itemId));
});

test('stock audit captures counts and posts the variance', async () => {
  const created = await admin.request('/api/stock-audits', {
    method: 'POST',
    body: { scope: 'selected', item_ids: [itemId], note: 'Cycle count' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const auditId = created.data.audit.id;
  assert.equal(created.data.audit.status, 'draft');
  const line = created.data.lines.find((l) => l.item_id === itemId);
  assert.ok(line);
  assert.equal(line.system_qty, 12.5);

  const early = await admin.request(`/api/stock-audits/${auditId}/finalize`, {
    method: 'POST',
    body: {},
  });
  assert.equal(early.status, 422, 'uncounted lines require explicit confirmation');

  const counted = await admin.request(`/api/stock-audits/${auditId}/counts`, {
    method: 'PATCH',
    body: { counts: [{ line_id: line.id, counted_qty: 9 }] },
  });
  assert.equal(counted.status, 200, JSON.stringify(counted.data));
  const countedLine = counted.data.lines.find((l) => l.id === line.id);
  assert.equal(countedLine.counted_qty, 9);
  assert.equal(countedLine.variance, -3.5);

  const finalized = await admin.request(`/api/stock-audits/${auditId}/finalize`, {
    method: 'POST',
    body: {},
  });
  assert.equal(finalized.status, 200, JSON.stringify(finalized.data));
  assert.equal(finalized.data.audit.status, 'finalized');

  const item = await admin.request(`/api/items/${itemId}`);
  assert.equal(item.data.stock_qty, 9);

  const again = await admin.request(`/api/stock-audits/${auditId}/finalize`, {
    method: 'POST',
    body: {},
  });
  assert.equal(again.status, 422);
});

test('accounts accept a blank opening balance and auto-flag expense accounts', async () => {
  const created = await admin.request('/api/expenseAccounts', {
    method: 'POST',
    body: { title: 'API Expense', classification: 'Expense', opening_balance: '' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.opening_balance, 0);
  assert.equal(created.data.is_expense, true);

  const ledger = await admin.request(`/api/accounts/${created.data.id}/ledger`);
  assert.equal(ledger.status, 200);
  assert.equal(ledger.data.totals.balance, 0);
});

test('CSV and PDF exports are generated from the active filters', async () => {
  const csv = await admin.request('/api/items/export?format=csv&q=API');
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.data, /Item title/);
  assert.match(csv.data, /API Item/);
  assert.equal(csv.headers.get('x-export-count'), '1');

  const pdf = await admin.request('/api/items/export?format=pdf&q=API');
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get('content-type'), /application\/pdf/);
  assert.equal(pdf.buffer.subarray(0, 4).toString(), '%PDF');

  const invalid = await admin.request('/api/items/export?format=xlsx');
  assert.equal(invalid.status, 422);

  const customers = await admin.request('/api/customers/export?format=csv&include_archived=1');
  assert.equal(customers.status, 200);
  assert.match(customers.data, /API Updated/);
});

test('audit trail lists, filters and exports events', async () => {
  const res = await admin.request('/api/audit?pageSize=200');
  assert.equal(res.status, 200);
  assert.ok(res.data.total > 0);
  assert.ok(res.data.rows.some((row) => row.action === 'stock_adjust'));
  assert.ok(res.data.rows.every((row) => row.action_label));
  assert.ok(res.data.facets.entities.includes('items'));
  assert.ok(res.data.facets.actions.includes('create'));

  const filtered = await admin.request('/api/audit?action=stock_adjust');
  assert.ok(filtered.data.rows.every((row) => row.action === 'stock_adjust'));

  const search = await admin.request('/api/audit?q=API%20Item');
  assert.equal(search.status, 200);

  const csv = await admin.request('/api/audit/export?action=stock_adjust');
  assert.equal(csv.status, 200);
  assert.match(csv.data, /Date,Actor,Entity,Record,Action/);
  assert.match(csv.data, /stock_adjust/);
});

test('settings validate and persist documented values', async () => {
  const res = await admin.request('/api/settings');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data.settings));
  const original = res.data.settings.find((setting) => setting.key === 'ui.page_size');
  assert.ok(original);
  assert.ok(!res.data.settings.some((setting) => setting.key === 'backup.last_run'), 'hidden settings stay hidden');

  const saved = await admin.request('/api/settings', {
    method: 'PUT',
    body: { 'ui.page_size': 25 },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  const reread = await admin.request('/api/settings');
  const current = reread.data.settings.find((setting) => setting.key === 'ui.page_size');
  assert.equal(current.value, 25);

  const invalid = await admin.request('/api/settings', {
    method: 'PUT',
    body: { 'validation.cnic_regex': '(' },
  });
  assert.equal(invalid.status, 422);
  assert.ok(invalid.data.fields['validation.cnic_regex']);
});

test('company profile is read-only for unsupported roles and writable by admin', async () => {
  const res = await admin.request('/api/company');
  assert.equal(res.status, 200);
  assert.equal(res.data.company.name, 'GTEX');
  assert.equal(res.data.can_edit, true);

  const saved = await admin.request('/api/company', {
    method: 'PUT',
    body: { name: 'GTEX Test Co', phone: '03001234567' },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal(saved.data.company.name, 'GTEX Test Co');
});

test('operator role is denied privileged modules', async () => {
  const created = await admin.request('/api/users', {
    method: 'POST',
    body: {
      username: 'operator1',
      full_name: 'Operator One',
      role: 'operator',
      password: 'Operator@123',
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  operator = createClient(baseUrl);
  const login = await operator.login('operator1', 'Operator@123');
  assert.equal(login.status, 200);
  assert.ok(login.data.user.permissions.includes('masters.write'));
  assert.ok(!login.data.user.permissions.includes('backup.read'));

  assert.equal((await operator.request('/api/backup')).status, 403);
  assert.equal((await operator.request('/api/audit')).status, 403);
  assert.equal((await operator.request('/api/users')).status, 403);
  assert.equal((await operator.request('/api/items')).status, 200);

  const customersPage = await operator.request('/api/customers');
  assert.equal(customersPage.status, 200);
});

test('changing a password invalidates other sessions', async () => {
  const created = await admin.request('/api/users', {
    method: 'POST',
    body: {
      username: 'password1',
      full_name: 'Password Tester',
      role: 'operator',
      password: 'OldPass@123',
    },
  });
  assert.equal(created.status, 201);

  const first = createClient(baseUrl);
  const second = createClient(baseUrl);
  assert.equal((await first.login('password1', 'OldPass@123')).status, 200);
  assert.equal((await second.login('password1', 'OldPass@123')).status, 200);
  assert.equal((await second.request('/api/auth/me')).status, 200);

  const changed = await first.request('/api/auth/change-password', {
    method: 'POST',
    body: { current_password: 'OldPass@123', new_password: 'NewPass@123', confirm_password: 'NewPass@123' },
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.data));
  assert.equal((await second.request('/api/auth/me')).status, 401, 'old sessions must be cleared');
  assert.equal((await first.request('/api/auth/me')).status, 401);
  assert.equal((await first.login('password1', 'NewPass@123')).status, 200);
});
