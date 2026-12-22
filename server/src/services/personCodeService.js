import { getDb } from '../db/database.js';
import { conflict } from '../core/errors.js';

/**
 * Customers, suppliers and employees share one person-code sequence. The code
 * is stored in each table's own column so existing schema and reports keep
 * working while a person can hold more than one role.
 */
export const PERSON_TYPES = [
  { table: 'customers', role: 'customer', label: 'Customer', codeColumn: 'manual_code', hasMobile2: true },
  { table: 'suppliers', role: 'supplier', label: 'Supplier', codeColumn: 'manual_code', hasMobile2: false },
  { table: 'employees', role: 'employee', label: 'Employee', codeColumn: 'employee_code', hasMobile2: false },
];

const BY_TABLE = new Map(PERSON_TYPES.map((type) => [type.table, type]));
const ROLE_ORDER = PERSON_TYPES.map((type) => type.role);

export function personTypeForTable(table) {
  return BY_TABLE.get(table) || null;
}

export function isPersonTable(table) {
  return BY_TABLE.has(table);
}

/** Match Pakistani mobile numbers regardless of +92 / 0 prefix or formatting. */
export function mobileKey(value) {
  const digits = String(value || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function displayName(row) {
  if (row.account_title && String(row.account_title).trim()) return String(row.account_title).trim();
  const name = [row.first_name, row.last_name].filter(Boolean).join(' ').trim();
  return name || row.title || row.name || '';
}

function cleanCode(value) {
  const code = String(value ?? '').trim();
  return code || null;
}

function addToMap(map, key, role) {
  if (!key) return;
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(role);
}

function orderedRoles(roles) {
  return ROLE_ORDER.filter((role) => roles.has(role));
}

async function rowsForMobile(db, mobile) {
  const key = mobileKey(mobile);
  if (!key) return [];
  const rows = await db
    .prepare(
      `SELECT 'customer' AS role, id, account_title, first_name, last_name, mobile, mobile2,
              manual_code AS code, active
       FROM customers
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(mobile, ''), '[^0-9]', '', 'g'), 10) = ?
          OR RIGHT(REGEXP_REPLACE(COALESCE(mobile2, ''), '[^0-9]', '', 'g'), 10) = ?
       UNION ALL
       SELECT 'supplier' AS role, id, account_title, first_name, last_name, mobile, NULL AS mobile2,
              manual_code AS code, active
       FROM suppliers
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(mobile, ''), '[^0-9]', '', 'g'), 10) = ?
       UNION ALL
       SELECT 'employee' AS role, id, account_title, first_name, last_name, mobile, NULL AS mobile2,
              employee_code AS code, active
       FROM employees
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(mobile, ''), '[^0-9]', '', 'g'), 10) = ?`,
    )
    .all(key, key, key, key);
  return rows.map((row) => ({ ...row, code: cleanCode(row.code), name: displayName(row) }));
}

function chooseExistingCode(rows) {
  const counts = new Map();
  for (const row of rows) {
    if (!row.code) continue;
    const normalized = row.code.toLowerCase();
    const entry = counts.get(normalized) || { code: row.code, count: 0 };
    entry.count += 1;
    counts.set(normalized, entry);
  }
  let selected = null;
  for (const entry of counts.values()) {
    if (!selected || entry.count > selected.count) selected = entry;
  }
  return selected?.code || null;
}

export async function lookupPersonByMobile(mobile) {
  const rows = await rowsForMobile(getDb(), mobile);
  if (!rows.length) return null;
  const roles = orderedRoles(new Set(rows.map((row) => row.role)));
  const code = chooseExistingCode(rows);
  const preferred =
    (code && rows.find((row) => row.code && row.code.toLowerCase() === code.toLowerCase())) || rows[0];
  return {
    code,
    name: preferred.name,
    roles,
    records: rows.map((row) => ({
      role: row.role,
      id: row.id,
      name: row.name,
      code: row.code,
      active: Boolean(row.active),
    })),
  };
}

async function allocatePersonCode(db) {
  const rows = await db
    .prepare(
      `SELECT lower(trim(manual_code)) AS code FROM customers
       WHERE manual_code IS NOT NULL AND trim(manual_code) <> ''
       UNION
       SELECT lower(trim(manual_code)) FROM suppliers
       WHERE manual_code IS NOT NULL AND trim(manual_code) <> ''
       UNION
       SELECT lower(trim(employee_code)) FROM employees
       WHERE employee_code IS NOT NULL AND trim(employee_code) <> ''`,
    )
    .all();
  const used = new Set(rows.map((row) => row.code));
  let next = 1;
  while (used.has(String(next).padStart(4, '0'))) next += 1;
  if (next > 9999) {
    throw conflict('All 4-digit person codes are already in use.');
  }
  return String(next).padStart(4, '0');
}

/**
 * Assign the shared person code for a new customer, supplier or employee.
 * Must run inside the create transaction so the advisory lock and uniqueness
 * checks cover concurrent requests.
 */
export async function preparePersonCode(resource, data) {
  const type = personTypeForTable(resource.table);
  if (!type) return;

  const db = getDb();
  await db.prepare("SELECT pg_advisory_xact_lock(hashtext('gtex_person_code'))").get();

  const matches = await rowsForMobile(db, data.mobile);
  const sameRole = matches.find((row) => row.role === type.role);
  if (sameRole) {
    const label = type.label.toLowerCase();
    const message = sameRole.code
      ? `This mobile number is already registered as a ${label} (code ${sameRole.code}).`
      : `This mobile number is already registered as a ${label}.`;
    throw conflict(message, { mobile: message });
  }

  data[type.codeColumn] = chooseExistingCode(matches) || (await allocatePersonCode(db));
}

/**
 * Attach person_code and person_roles to decorated person rows so the UI can
 * show when a customer, supplier or employee belongs to the same person.
 */
export async function attachPersonRolesToRows(resource, rows) {
  const type = personTypeForTable(resource.table);
  if (!type || !rows.length) return rows;

  const codes = new Set();
  const mobiles = new Set();
  for (const row of rows) {
    const code = cleanCode(row[type.codeColumn]);
    if (code) codes.add(code.toLowerCase());
    const mobile = mobileKey(row.mobile);
    if (mobile) mobiles.add(mobile);
    if (type.hasMobile2) {
      const mobile2 = mobileKey(row.mobile2);
      if (mobile2) mobiles.add(mobile2);
    }
  }

  const codeRoles = new Map();
  const mobileRoles = new Map();
  if (codes.size || mobiles.size) {
    const db = getDb();
    const codeList = [...codes];
    const mobileList = [...mobiles];
    for (const peer of PERSON_TYPES) {
      const clauses = [];
      const args = [];
      if (codeList.length) {
        clauses.push(
          `lower(trim(COALESCE(${peer.codeColumn}, ''))) IN (${codeList.map(() => '?').join(', ')})`,
        );
        args.push(...codeList);
      }
      if (mobileList.length) {
        const placeholders = mobileList.map(() => '?').join(', ');
        clauses.push(
          `RIGHT(REGEXP_REPLACE(COALESCE(mobile, ''), '[^0-9]', '', 'g'), 10) IN (${placeholders})`,
        );
        args.push(...mobileList);
        if (peer.hasMobile2) {
          clauses.push(
            `RIGHT(REGEXP_REPLACE(COALESCE(mobile2, ''), '[^0-9]', '', 'g'), 10) IN (${placeholders})`,
          );
          args.push(...mobileList);
        }
      }
      if (!clauses.length) continue;
      const peerRows = await db
        .prepare(
          `SELECT ${peer.codeColumn} AS code, mobile, ${peer.hasMobile2 ? 'mobile2' : 'NULL AS mobile2'}
           FROM ${peer.table}
           WHERE ${clauses.join(' OR ')}`,
        )
        .all(...args);
      for (const peerRow of peerRows) {
        const code = cleanCode(peerRow.code);
        if (code) addToMap(codeRoles, code.toLowerCase(), peer.role);
        addToMap(mobileRoles, mobileKey(peerRow.mobile), peer.role);
        if (peer.hasMobile2) addToMap(mobileRoles, mobileKey(peerRow.mobile2), peer.role);
      }
    }
  }

  for (const row of rows) {
    const code = cleanCode(row[type.codeColumn]);
    row.person_code = code;
    const roles = new Set([type.role]);
    if (code) {
      for (const role of codeRoles.get(code.toLowerCase()) || []) roles.add(role);
    }
    const mobile = mobileKey(row.mobile);
    if (mobile) {
      for (const role of mobileRoles.get(mobile) || []) roles.add(role);
    }
    if (type.hasMobile2) {
      const mobile2 = mobileKey(row.mobile2);
      if (mobile2) {
        for (const role of mobileRoles.get(mobile2) || []) roles.add(role);
      }
    }
    row.person_roles = orderedRoles(roles);
  }
  return rows;
}
