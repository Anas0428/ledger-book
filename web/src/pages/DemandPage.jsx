import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Warehouse, Download, Search, AlertTriangle, Package } from 'lucide-react';
import { api } from '../api.js';
import { useMeta } from '../context/MetaContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatMoney, formatQty } from '../utils.js';
import PageHeader from '../components/PageHeader.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Badge from '../components/Badge.jsx';
import { TableSkeleton } from '../components/Loading.jsx';

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+@\t\r]/.test(text) || (/^-/.test(text) && !/^-?\d+(\.\d+)?$/.test(text))) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export default function DemandPage() {
  const { t } = useTranslation();
  const { settings } = useMeta();
  const { notify } = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState("");
  const currency = settings.currency || 'PKR';

  useEffect(() => {
    let active = true;
    api('/items/demand')
      .then((data) => active && setRows(data.rows))
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      [row.title, row.manual_code, row.barcode, row.category_id_label, row.brand_id_label]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
  }, [rows, query]);

  function exportCsv() {
    const header = [
      t('reports.item'),
      t('reports.manualCode'),
      t('reports.barcode'),
      t('reports.category'),
      t('reports.company'),
      t('reports.stock'),
      t('reports.minimumQuantity'),
      t('reports.shortage'),
      t('reports.purchasePrice'),
      t('reports.salePrice'),
    ];
    const lines = [header.map(csvCell).join(',')];
    for (const row of filtered) {
      const shortage = Math.max(0, Number(row.min_qty || 0) - Number(row.stock_qty || 0));
      lines.push(
        [
          row.title,
          row.manual_code,
          row.barcode,
          row.category_id_label,
          row.brand_id_label,
          row.stock_qty,
          row.min_qty,
          shortage,
          row.purchase_price,
          row.sale_price,
        ]
          .map(csvCell)
          .join(','),
      );
    }
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = t('layout.titleDemandList').toLowerCase().replace(/\s+/g, '-') + '.csv';
    link.click();
    URL.revokeObjectURL(url);
    notify(t('reports.demandItemsExported', { count: filtered.length }));
  }

  return (
    <div>
      <PageHeader
        eyebrow={t("reports.inventory")}
        title={t("reports.demandList")}
        subtitle={t("reports.itemsWhoseAvailableQuantityIsAtOr")}
        backTo="/reports"
        backLabel={t('reports.backToReports')}
        actions={
          <>
            <Link to="/items" className="btn btn-secondary">
              <Package size={16} />{' '}{t("reports.items")}{' '}</Link>
            <button type="button" className="btn btn-primary" onClick={exportCsv} disabled={!filtered.length}>
              <Download size={16} />{' '}{t("reports.exportCsv")}{' '}</button>
          </>
        }
      />

      <div className="toolbar">
        <div className="toolbar-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("reports.filterDemandItems")}
            aria-label={t("reports.filterDemandList")}
          />
        </div>
        <div className="toolbar-actions">
          <Badge tone={filtered.length ? 'amber' : 'green'} dot>
            {filtered.length}{' '}{t("reports.itemSNeedAttention")}{' '}</Badge>
        </div>
      </div>

      <div className="table-card">
        {loading ? (
          <TableSkeleton rows={7} cols={8} />
        ) : error ? (
          <div className="error-panel">
            <AlertTriangle size={20} />
            <div>
              <strong>{t("reports.couldNotLoadTheDemandList")}</strong>
              <p>{error.message}</p>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Warehouse}
            title={rows.length ? t('reports.noMatchingDemandItems') : t('reports.noItemsBelowThreshold')}
            message={
              rows.length
                ? t('reports.changeFilterToSeeOtherDemandItems')
                : t('reports.allActiveItemsAboveMinimum')
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("reports.item")}</th>
                  <th>{t("reports.code")}</th>
                  <th>{t("reports.category")}</th>
                  <th>{t("reports.company")}</th>
                  <th className="num">{t("reports.stock")}</th>
                  <th className="num">{t("reports.minimum")}</th>
                  <th className="num">{t("reports.shortage")}</th>
                  <th className="num">{t("reports.purchase")}</th>
                  <th className="num">{t("reports.sale")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const shortage = Math.max(0, Number(row.min_qty || 0) - Number(row.stock_qty || 0));
                  return (
                    <tr key={row.id}>
                      <td>
                        <Link to={`/items/${row.id}`} className="table-link">
                          {row.title}
                        </Link>
                        <div className="muted small">{row.barcode}</div>
                      </td>
                      <td>{row.manual_code || '—'}</td>
                      <td>{row.category_id_label || '—'}</td>
                      <td>{row.brand_id_label || '—'}</td>
                      <td className="num">
                        {Number(row.stock_qty) <= 0 ? (
                          <Badge tone="red">{formatQty(row.stock_qty)}</Badge>
                        ) : (
                          formatQty(row.stock_qty)
                        )}
                      </td>
                      <td className="num">{formatQty(row.min_qty)}</td>
                      <td className="num text-warning strong">+{formatQty(shortage)}</td>
                      <td className="num">{formatMoney(row.purchase_price, currency)}</td>
                      <td className="num">{formatMoney(row.sale_price, currency)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
