import { getDb } from '../db/database.js';
import { fromMinor } from '../core/money.js';

const BALANCE_DOCS = {
  sale: { table: 'sales_transactions', partyFk: 'customer_id' },
  purchase: { table: 'purchase_transactions', partyFk: 'supplier_id' },
};

function balanceDoc(docType) {
  const config = BALANCE_DOCS[docType];
  if (!config) throw new Error(`Unknown balance document type: ${docType}`);
  return config;
}

/**
 * Party balance immediately before a document. Finalized bills on earlier
 * dates, and earlier bills on the same date, make up the previous balance.
 */
export async function previousPartyBalance(docType, partyId, documentDate, excludeId = null) {
  const config = balanceDoc(docType);
  if (!partyId) return 0;
  const date = String(documentDate || '').slice(0, 10);
  const exclude = excludeId ? Number(excludeId) : null;
  const where = [
    `${config.partyFk} = ?`,
    "status = 'finalized'",
    '(document_date < ? OR (document_date = ? AND id < ?))',
  ];
  const args = [Number(partyId), date, date, exclude ?? 2147483647];
  if (exclude) {
    where.push('id <> ?');
    args.push(exclude);
  }
  const row = await getDb()
    .prepare(
      `SELECT COALESCE(SUM(total), 0) AS total
       FROM ${config.table}
       WHERE ${where.join(' AND ')}`,
    )
    .get(...args);
  return fromMinor(Number(row?.total || 0), 'money');
}

export async function tradeBalances(docType, transaction, partyId) {
  const previous = await previousPartyBalance(
    docType,
    partyId ?? transaction?.[docType === 'sale' ? 'customer_id' : 'supplier_id'],
    transaction?.document_date,
    transaction?.id || null,
  );
  const currentBill =
    transaction?.status === 'cancelled'
      ? 0
      : fromMinor(Number(transaction?.total || 0), 'money');
  return {
    previous_balance: previous,
    current_bill: currentBill,
    final_balance: Number((previous + currentBill).toFixed(2)),
  };
}

/** Outstanding balance for a customer (all finalized sales). */
export async function customerCurrentBalance(customerId) {
  const row = await getDb()
    .prepare(
      `SELECT COALESCE(SUM(total), 0) AS total
       FROM sales_transactions
       WHERE customer_id = ? AND status = 'finalized'`,
    )
    .get(Number(customerId));
  return fromMinor(Number(row?.total || 0), 'money');
}
