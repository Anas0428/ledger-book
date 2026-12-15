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
    const header = ['Item', 'Manual code', 'Barcode', 'Category', 'Company', 'Stock', 'Minimum quantity', 'Shortage', 'Purchase price', 'Sale price'];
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
    link.download = 'demand-list.csv';
    link.click();
    URL.revokeObjectURL(url);
    notify(`${filtered.length} demand item(s) exported.`);
  }

  return (
    <div>
      <PageHeader
        eyebrow="Inventory"
        title="Demand list"
        subtitle="Items whose available quantity is at or below their configured minimum reorder quantity."
        backTo="/reports"
        backLabel="Back to reports"
        actions={
          <>
            <Link to="/items" className="btn btn-secondary">
              <Package size={16} /> Items
            </Link>
            <button type="button" className="btn btn-primary" onClick={exportCsv} disabled={!filtered.length}>
              <Download size={16} /> Export CSV
            </button>
          </>
        }
      />

      <div className="toolbar">
        <div className="toolbar-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter demand items…"
            aria-label="Filter demand list"
          />
        </div>
        <div className="toolbar-actions">
          <Badge tone={filtered.length ? 'amber' : 'green'} dot>
            {filtered.length} item(s) need attention
          </Badge>
        </div>
      </div>

      <div className="table-card">
        {loading ? (
          <TableSkeleton rows={7} cols={8} />
        ) : error ? (
          <div className="error-panel">
            <AlertTriangle size={20} />
            <div>
              <strong>Could not load the demand list</strong>
              <p>{error.message}</p>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Warehouse}
            title={rows.length ? 'No matching demand items' : 'No items below threshold'}
            message={
              rows.length
                ? 'Change the filter to see other demand items.'
                : 'All active items are above their minimum reorder quantity.'
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Code</th>
                  <th>Category</th>
                  <th>Company</th>
                  <th className="num">Stock</th>
                  <th className="num">Minimum</th>
                  <th className="num">Shortage</th>
                  <th className="num">Purchase</th>
                  <th className="num">Sale</th>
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
