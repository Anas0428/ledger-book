import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, TrendingUp, Package, AlertTriangle } from 'lucide-react';
import { api } from '../api.js';
import { useMeta } from '../context/MetaContext.jsx';
import { formatMoney, formatQty } from '../utils.js';
import PageHeader from '../components/PageHeader.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Badge from '../components/Badge.jsx';
import { TableSkeleton } from '../components/Loading.jsx';

export default function SearchRatePage() {
  const { settings } = useMeta();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramQ = searchParams.get('q') || '';
  const [query, setQuery] = useState(paramQ);
  const [debounced, setDebounced] = useState(paramQ.trim());
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const currency = settings.currency || 'PKR';

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (paramQ !== debounced && paramQ !== query.trim()) {
      setQuery(paramQ);
      setDebounced(paramQ.trim());
    }
  }, [paramQ, debounced, query]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api(`/search-rate?q=${encodeURIComponent(debounced)}`, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setRows(data.rows);
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [debounced]);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (debounced) next.set('q', debounced);
    else next.delete('q');
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  return (
    <div>
      <PageHeader
        eyebrow="Inventory lookup"
        title="Search rate"
        subtitle="Look up an item by name, manual code or barcode to see current purchase, sale, minimum and margin values."
      />

      <div className="search-hero">
        <Search size={20} aria-hidden="true" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Scan a barcode or type an item name, code or barcode…"
          aria-label="Search item rates"
          autoComplete="off"
          role="searchbox"
        />
        {loading ? <span className="searching" role="status">Searching…</span> : null}
      </div>

      <div className="search-rate-meta" aria-live="polite">
        <span>{rows.length} result(s){debounced ? ` for “${debounced}”` : ' (showing first 50 active items)'}</span>
        <span className="muted">Margin is calculated from purchase and sale price.</span>
      </div>

      <div className="table-card" aria-busy={loading}>
        {loading ? (
          <TableSkeleton rows={6} cols={8} />
        ) : error ? (
          <div className="error-panel">
            <AlertTriangle size={20} aria-hidden="true" />
            <div>
              <strong>Search failed</strong>
              <p>{error.message}</p>
            </div>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No matching items"
            message="Try a different item name, manual code or barcode."
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Barcode</th>
                  <th scope="col">Category / company</th>
                  <th scope="col" className="num">Stock</th>
                  <th scope="col" className="num">Purchase</th>
                  <th scope="col" className="num">Sale</th>
                  <th scope="col" className="num">Minimum</th>
                  <th scope="col" className="num">Margin</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link to={`/items/${row.id}`} className="table-link">
                        {row.title}
                      </Link>
                      <div className="muted small">{row.manual_code || 'No manual code'}</div>
                    </td>
                    <td>{row.barcode || '—'}</td>
                    <td>
                      <div>{row.category_id_label || '—'}</div>
                      <div className="muted small">{row.brand_id_label || '—'}</div>
                    </td>
                    <td className="num">
                      {Number(row.stock_qty) <= 0 ? <Badge tone="red">0</Badge> : formatQty(row.stock_qty)}
                    </td>
                    <td className="num">{formatMoney(row.purchase_price, currency)}</td>
                    <td className="num strong">{formatMoney(row.sale_price, currency)}</td>
                    <td className="num">{formatMoney(row.min_sale_price, currency)}</td>
                    <td className="num">
                      {row.margin === null ? (
                        '—'
                      ) : (
                        <span className={row.margin >= 0 ? 'text-success' : 'text-warning'}>
                          <TrendingUp size={13} aria-hidden="true" /> {formatMoney(row.margin, currency)}
                          {row.margin_percent !== null ? ` · ${row.margin_percent}%` : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
