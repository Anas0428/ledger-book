import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  BookOpen,
  Download,
  Edit3,
  Landmark,
  Plus,
  RefreshCw,
  RotateCcw,
  Users,
} from 'lucide-react';
import { api, download, queryString } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';
import RefSelect from '../components/RefSelect.jsx';
import { Spinner } from '../components/Loading.jsx';
import { formatMoney } from '../utils.js';
import { useMetaT } from '../i18n/meta.js';

const GROUP_ORDER = [
  { key: 'Asset', label: 'Assets', tone: 'blue' },
  { key: 'Income', label: 'Income', tone: 'green' },
  { key: 'Expense', label: 'Expenses', tone: 'red' },
  { key: 'Liability', label: 'Liabilities', tone: 'amber' },
  { key: 'Equity', label: 'Equity', tone: 'purple' },
];

function flattenGroup(nodes) {
  const out = [];
  const walk = (list, depth) => {
    for (const node of list) {
      out.push({ node, depth });
      if (node.children?.length) walk(node.children, depth + 1);
    }
  };
  walk(nodes || [], 0);
  return out;
}

export default function ChartOfAccountsPage() {
  const { t } = useTranslation();
  const mt = useMetaT();
  const { has } = useAuth();
  const { notify } = useToast();
  const [includeArchived, setIncludeArchived] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [archiving, setArchiving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [customerData, setCustomerData] = useState({ rows: [], cities: [], categories: [] });
  const [customerCity, setCustomerCity] = useState('');
  const [customerCategory, setCustomerCategory] = useState('');
  const [selectedCustomers, setSelectedCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customerError, setCustomerError] = useState(null);
  const [exportingCustomers, setExportingCustomers] = useState(false);

  const canWrite = has('accounts.write');
  const canLedger = has('ledger.read');
  const canExportLedger = has('ledger.export');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api(`/accounts/tree${queryString({ include_archived: includeArchived ? 1 : undefined })}`)
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [includeArchived, reloadKey]);

  useEffect(() => {
    if (!canLedger) return undefined;
    let active = true;
    setCustomersLoading(true);
    setCustomerError(null);
    api(
      `/ledger/customers${queryString({
        city_id: customerCity || undefined,
        category_id: customerCategory || undefined,
      })}`,
    )
      .then((result) => {
        if (!active) return;
        setCustomerData(result);
        setSelectedCustomers((current) =>
          current.filter((id) => (result.rows || []).some((row) => Number(row.id) === Number(id))),
        );
      })
      .catch((err) => active && setCustomerError(err))
      .finally(() => active && setCustomersLoading(false));
    return () => {
      active = false;
    };
  }, [canLedger, customerCity, customerCategory, reloadKey]);

  function changeCustomerCity(value) {
    setCustomerCity(value);
    setCustomerCategory('');
    setSelectedCustomers([]);
  }

  function changeCustomerCategory(value) {
    setCustomerCategory(value);
    setSelectedCustomers([]);
  }

  function toggleCustomer(id, checked) {
    setSelectedCustomers((current) =>
      checked ? [...new Set([...current, Number(id)])] : current.filter((item) => Number(item) !== Number(id)),
    );
  }

  function toggleAllCustomers(checked) {
    setSelectedCustomers(checked ? customerData.rows.map((row) => Number(row.id)) : []);
  }

  async function exportCustomerLedgers(format = 'pdf') {
    if (exportingCustomers) return;
    setExportingCustomers(true);
    try {
      const params = {
        city_id: customerCity || undefined,
        category_id: customerCategory || undefined,
        customer_ids: selectedCustomers.length ? selectedCustomers.join(',') : undefined,
        format,
      };
      await download(
        `/ledger/customers/export${queryString(params)}`,
        format === 'pdf' ? 'customer-ledgers.pdf' : 'customer-ledgers.csv',
      );
      notify(
        selectedCustomers.length
          ? t('accounts.exportedSelectedCustomerLedgers', { count: selectedCustomers.length })
          : t('accounts.exportedCustomerLedgers'),
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setExportingCustomers(false);
    }
  }

  async function archiveAccount() {
    if (!archiving) return;
    setBusy(true);
    try {
      await api(`/accounts/${archiving.id}`, { method: 'DELETE' });
      notify(t('accounts.accountArchivedToast', { name: archiving.title }));
      setArchiving(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function restoreAccount(account) {
    try {
      await api(`/accounts/${account.id}/restore`, { method: 'POST' });
      notify(t('accounts.accountRestoredToast', { name: account.title }));
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const grouped = data?.grouped || {};
  const shareholder = grouped.Shareholder || [];
  const equityNodes = [...(grouped.Equity || []), ...shareholder];
  const allCustomersSelected =
    customerData.rows.length > 0 &&
    customerData.rows.every((row) => selectedCustomers.includes(Number(row.id)));

  return (
    <div>
      <PageHeader
        eyebrow={t("accounts.accounts")}
        title={t("accounts.chartOfAccounts2")}
        subtitle={t("accounts.separateAccountCodesAndNamesParentChild")}
        actions={
          <div className="header-buttons">
            {canWrite ? (
              <Link to="/accounts/new" className="btn btn-primary">
                <Plus size={16} />{' '}{t("accounts.addAccount")}{' '}</Link>
            ) : null}
            <label className="filter-check">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />{t("accounts.showArchived")}{' '}</label>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} />{' '}{t("accounts.refresh")}{' '}</button>
          </div>
        }
      />

      {error ? (
        <div className="alert alert-error">
          <AlertCircle size={17} /> {error.message}
        </div>
      ) : null}

      {loading && !data ? <Spinner label={t("accounts.loadingChartOfAccounts")} /> : null}

      {data ? (
        <>
          <div className="detail-grid">
            <div>
              <span>{t("accounts.totalAccounts")}</span>
              <strong>{data.total}</strong>
            </div>
            {GROUP_ORDER.map((group) => (
              <div key={group.key}>
                <span>{mt(group.label)}</span>
                <strong>{(grouped[group.key] || []).length}</strong>
              </div>
            ))}
            {shareholder.length ? (
              <div>
                <span>{t("accounts.shareholderUnderEquity")}</span>
                <strong>{shareholder.length}</strong>
              </div>
            ) : null}
          </div>

          {canLedger ? (
            <section className="panel customer-ledger-panel">
              <div className="panel-head">
                <div>
                  <h2>
                    <Users size={17} />{' '}{t("accounts.customerLedgerPdf")}{' '}</h2>
                  <p>{t("accounts.filterCustomersByCityThenCategorySelect")}{' '}</p>
                </div>
                {canExportLedger ? (
                  <div className="header-buttons">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => exportCustomerLedgers('csv')}
                      disabled={exportingCustomers}
                    >{t("accounts.exportCsv")}{' '}</button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => exportCustomerLedgers('pdf')}
                      disabled={exportingCustomers || customersLoading}
                    >
                      <Download size={15} />
                      {selectedCustomers.length
                        ? t('accounts.downloadSelectedPdf', { count: selectedCustomers.length })
                        : t('accounts.downloadPdf')}
                    </button>
                  </div>
                ) : null}
              </div>

              {customerError ? (
                <div className="alert alert-error">
                  <AlertCircle size={17} /> {customerError.message}
                </div>
              ) : null}

              <div className="form-grid three">
                <label className="field">
                  <span className="field-label">{t("accounts.city")}</span>
                  <RefSelect
                    refName="cities"
                    value={customerCity ? Number(customerCity) : null}
                    onChange={(value) => changeCustomerCity(value ? String(value) : '')}
                    placeholder={t("accounts.allCities")}
                  />
                </label>
                <label className="field">
                  <span className="field-label">{t("accounts.category")}</span>
                  <select value={customerCategory} onChange={(e) => changeCustomerCategory(e.target.value)}>
                    <option value="">{t("accounts.allCategories")}</option>
                    {(customerData.categories || []).map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.title}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="field customer-filter-summary">
                  <span className="field-label">{t("accounts.matchedCustomers")}</span>
                  <strong>
                    {customersLoading ? t('accounts.loadingShort') : t('accounts.customersCount', { count: customerData.rows.length })}
                  </strong>
                  {selectedCustomers.length ? (
                    <span>{selectedCustomers.length}{' '}{t("accounts.selectedForExport")}</span>
                  ) : (
                    <span>{t("accounts.selectCustomersBelowOrExportAllMatched")}</span>
                  )}
                </div>
              </div>

              <div className="table-scroll">
                <table className="data-table compact">
                  <thead>
                    <tr>
                      <th style={{ width: 38 }}>
                        <input
                          type="checkbox"
                          checked={allCustomersSelected}
                          onChange={(e) => toggleAllCustomers(e.target.checked)}
                          aria-label={t("accounts.selectAllCustomers")}
                        />
                      </th>
                      <th>{t("accounts.customer")}</th>
                      <th>{t("accounts.code")}</th>
                      <th>{t("accounts.city")}</th>
                      <th>{t("accounts.category")}</th>
                      <th>{t("accounts.mobile")}</th>
                      <th className="num">{t("accounts.outstandingBalance")}</th>
                      <th className="num">{t("accounts.bills")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customersLoading && !customerData.rows.length ? (
                      <tr>
                        <td colSpan={8}>
                          <Spinner label={t("accounts.loadingCustomers")} />
                        </td>
                      </tr>
                    ) : !customerData.rows.length ? (
                      <tr>
                        <td colSpan={8} className="muted">{t("accounts.noCustomersMatchTheSelectedCityAnd")}{' '}</td>
                      </tr>
                    ) : (
                      customerData.rows.map((customer) => {
                        const checked = selectedCustomers.includes(Number(customer.id));
                        return (
                          <tr key={customer.id} className={checked ? 'row-selected' : ''}>
                            <td>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => toggleCustomer(customer.id, e.target.checked)}
                                aria-label={t('accounts.selectCustomer', { name: customer.display_name })}
                              />
                            </td>
                            <td>
                              <Link to={`/customers/${customer.id}`} className="table-link">
                                {customer.display_name || '-'}
                              </Link>
                            </td>
                            <td className="mono">{customer.manual_code || '-'}</td>
                            <td>{customer.city_name || '-'}</td>
                            <td>{customer.category_name || '-'}</td>
                            <td>{customer.mobile || '-'}</td>
                            <td className="num">{formatMoney(customer.balance)}</td>
                            <td className="num">{customer.bill_count}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {GROUP_ORDER.map((group) => {
            const nodes = group.key === 'Equity' ? equityNodes : grouped[group.key] || [];
            if (!nodes.length) return null;
            const rows = flattenGroup(nodes);
            return (
              <section className="panel" key={group.key}>
                <div className="panel-head">
                  <div>
                    <h2>
                      <Landmark size={17} /> {mt(group.label)}
                    </h2>
                    <p>{rows.length}{' '}{t("accounts.accountSInThisGrouping")}</p>
                  </div>
                  <Badge tone={group.tone}>{mt(group.label)}</Badge>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("accounts.accountCode")}</th>
                        <th>{t("accounts.accountName")}</th>
                        <th>{t("accounts.classification")}</th>
                        <th className="num">{t("accounts.openingBalance")}</th>
                        <th className="num">{t("accounts.ledgerEntries")}</th>
                        <th>{t("accounts.flags")}</th>
                        <th className="num">{t("accounts.actions")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ node, depth }) => (
                        <tr key={node.id} className={!node.active ? 'row-archived' : ''}>
                          <td className="mono">{node.code || '-'}</td>
                          <td>
                            <span style={{ paddingLeft: depth * 18 }}>
                              {depth > 0 ? <span className="muted">└ </span> : null}
                              <Link to={`/accounts/${node.id}`} className="table-link">
                                {node.title}
                              </Link>
                            </span>
                          </td>
                          <td>
                            <Badge tone={group.tone}>{mt(node.classification)}</Badge>
                          </td>
                          <td className="num">{formatMoney(node.opening_balance)}</td>
                          <td className="num">
                            {node.ledger_entry_count}
                            {node.ledger_entry_count > 0 ? (
                              <div className="muted small">{t("accounts.postedReferencesArchiveOnly")}</div>
                            ) : null}
                          </td>
                          <td>
                            {node.is_expense ? <Badge tone="red">{t("accounts.expense")}</Badge> : null}{' '}
                            {node.is_shareholder ? <Badge tone="teal">{t("accounts.shareholder")}</Badge> : null}{' '}
                            {!node.active ? <Badge tone="gray">{t("accounts.archived")}</Badge> : null}
                          </td>
                          <td className="num">
                            <div className="header-buttons" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                              <Link to={`/accounts/${node.id}`} className="btn btn-secondary btn-sm" title={t("accounts.openLedger")}>
                                <BookOpen size={14} />
                              </Link>
                              {canWrite ? (
                                <Link
                                  to={`/accounts/${node.id}/edit`}
                                  className="btn btn-secondary btn-sm"
                                  title={t("accounts.editAccount")}
                                >
                                  <Edit3 size={14} />
                                </Link>
                              ) : null}
                              {canWrite && node.active ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  title={t("accounts.archiveAccount")}
                                  onClick={() => setArchiving(node)}
                                >
                                  <Archive size={14} />
                                </button>
                              ) : null}
                              {canWrite && !node.active ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  title={t("accounts.restoreAccount")}
                                  onClick={() => restoreAccount(node)}
                                >
                                  <RotateCcw size={14} />
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </>
      ) : null}

      {archiving ? (
        <Modal
          title={t('accounts.archiveAccountTitle', { name: archiving.title })}
          subtitle={t("accounts.accountsAreDeactivatedRatherThanDeletedSo")}
          onClose={() => setArchiving(null)}
          danger
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setArchiving(null)}>{t("accounts.cancel")}{' '}</button>
              <button type="button" className="btn btn-danger" onClick={archiveAccount} disabled={busy}>
                <Archive size={15} />{' '}{t("accounts.archiveAccount")}{' '}</button>
            </>
          }
        >
          {archiving.ledger_entry_count > 0 ? (
            <div className="alert alert-warning">
              <AlertCircle size={17} />
              <div>
                <strong>{t("accounts.thisAccountHas")}{' '}{archiving.ledger_entry_count}{' '}{t("accounts.ledgerEntryIes")}</strong>
                <p>{t("accounts.deletionIsNotAllowedArchivingHidesIt")}</p>
              </div>
            </div>
          ) : (
            <p>{t("accounts.thisAccountHasNoLedgerEntriesAnd")}</p>
          )}
          {archiving.mapping_count > 0 ? (
            <div className="alert alert-warning">
              <AlertCircle size={17} />
              <div>
                <strong>{archiving.mapping_count}{' '}{t("accounts.activeExpenseMappingSUseThisAccount")}</strong>
                <p>{t("accounts.updateThoseMappingsIfTheAccountShould")}</p>
              </div>
            </div>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
