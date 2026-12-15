import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Download,
  FileText,
  Filter,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Edit3,
  Archive,
  RotateCcw,
  Users,
  Package,
} from 'lucide-react';
import { api, download, queryString, fileUrl } from '../api.js';
import { useMeta } from '../context/MetaContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatDate, formatMoney, formatPercent, formatQty, firstOfMonthInput } from '../utils.js';
import PageHeader from './PageHeader.jsx';
import Pagination from './Pagination.jsx';
import EmptyState from './EmptyState.jsx';
import Badge from './Badge.jsx';
import RefSelect from './RefSelect.jsx';
import { TableSkeleton } from './Loading.jsx';

export default function ResourceList({
  resourceKey,
  basePath,
  title,
  subtitle,
  eyebrow,
  reportMode = false,
  extraToolbar = null,
  extraFilters = null,
  headerActions = null,
  hiddenColumns = [],
  defaultFilters = {},
  newPath,
  editPath,
  onQueryChange,
  rowActions,
  hideNew = false,
  emptyAction,
  reloadToken = 0,
}) {
  const { getResource, settings } = useMeta();
  const { has } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const resource = getResource(resourceKey);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filters, setFilters] = useState(defaultFilters);
  const [from, setFrom] = useState(reportMode ? firstOfMonthInput() : '');
  const [to, setTo] = useState('');
  const [showFilters, setShowFilters] = useState(reportMode);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(resource?.pageSize || 20);
  const [sort, setSort] = useState(resource?.defaultSort || 'id');
  const [dir, setDir] = useState(resource?.defaultDir || 'desc');
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const onQueryRef = useRef(onQueryChange);
  onQueryRef.current = onQueryChange;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!resource) return;
    setPageSize(resource.pageSize || 20);
    setSort(resource.defaultSort || 'id');
    setDir(resource.defaultDir || 'desc');
    setFilters(defaultFilters);
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resourceKey, resource?.pageSize]);

  const params = useMemo(() => {
    const result = {
      q: debouncedQuery || undefined,
      page,
      pageSize,
      sort,
      dir,
      include_archived: includeArchived ? 1 : undefined,
      ...filters,
    };
    if (from) result.from = from;
    if (to) result.to = to;
    return result;
  }, [debouncedQuery, page, pageSize, sort, dir, includeArchived, filters, from, to]);

  useEffect(() => {
    if (!resource) return undefined;
    let active = true;
    setLoading(true);
    setError(null);
    api(`/${resourceKey}${queryString(params)}`)
      .then((data) => {
        if (!active) return;
        setRows(data.rows);
        setTotal(data.total);
        setPages(data.pages);
        setPage(data.page);
        const { page: _p, pageSize: _ps, sort: _s, dir: _d, ...queryForParent } = params;
        onQueryRef.current?.(queryForParent);
      })
      .catch((err) => {
        if (active) setError(err);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [resourceKey, resource, params, reloadKey, reloadToken]);

  const activeFilterCount = useMemo(() => {
    let count = Object.values(filters).filter((v) => v !== '' && v !== null && v !== undefined && v !== false).length;
    if (from) count += 1;
    if (to) count += 1;
    return count;
  }, [filters, from, to]);

  const columns = useMemo(() => {
    if (!resource) return [];
    return resource.listColumns
      .filter((col) => !hiddenColumns.includes(col))
      .filter((col) => col === 'display_name' || resource.fields.some((f) => f.name === col))
      .map((col) => {
        const field = resource.fields.find((f) => f.name === col);
        return {
          key: col,
          label: col === 'display_name' ? 'Name' : field?.label || col,
          field,
          sortable: resource.sortable?.includes(col),
        };
      });
  }, [resource, hiddenColumns]);

  if (!resource) {
    return <TableSkeleton rows={8} cols={5} />;
  }

  const canWrite = resource.permissions?.write;
  const canArchive = resource.permissions?.archive;
  const listPath = basePath || `/${resourceKey}`;
  const createPath = newPath || `${listPath}/new`;
  const canRead = resource.permissions?.read;

  function updateFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }));
    setPage(1);
  }

  function resetFilters() {
    setFilters({});
    setFrom(reportMode ? firstOfMonthInput() : '');
    setTo('');
    setQuery('');
    setPage(1);
  }

  function changeSort(col) {
    if (!resource.sortable?.includes(col)) return;
    if (sort === col) setDir(dir === 'asc' ? 'desc' : 'asc');
    else {
      setSort(col);
      setDir('asc');
    }
    setPage(1);
  }

  async function exportAs(format) {
    try {
      const exportParams = { ...params, format };
      delete exportParams.page;
      const count = await download(`/${resourceKey}/export${queryString(exportParams)}`, `${resourceKey}.${format}`);
      notify(`${count.toLocaleString()} record(s) exported.`);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function archive(row) {
    if (!window.confirm(`Archive this ${resource.singular.toLowerCase()}? Historical references are preserved.`)) return;
    try {
      await api(`/${resourceKey}/${row.id}`, { method: 'DELETE' });
      notify(`${resource.singular} archived.`);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function restore(row) {
    try {
      await api(`/${resourceKey}/${row.id}/restore`, { method: 'POST' });
      notify(`${resource.singular} restored.`);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  function cellValue(row, col) {
    const field = col.field;
    const raw = row[col.key];
    if (col.key === 'display_name') {
      return (
        <div className="primary-cell">
          <span>{row.display_name || '—'}</span>
          {row.manual_code ? <small>{row.manual_code}</small> : null}
        </div>
      );
    }
    if (field?.type === 'ref') return row[`${col.key}_label`] || '—';
    if (raw === null || raw === undefined || raw === '') return '—';
    if (field?.type === 'money') return formatMoney(raw, settings.currency || 'PKR');
    if (field?.type === 'qty') {
      const low = col.key === 'stock_qty' && row.min_qty > 0 && Number(raw) <= Number(row.min_qty);
      return <span className={low ? 'text-warning strong' : ''}>{formatQty(raw)}</span>;
    }
    if (field?.type === 'percent') return formatPercent(raw);
    if (field?.type === 'date') return formatDate(raw);
    if (field?.type === 'boolean') {
      return raw ? <Badge tone="green">Yes</Badge> : <Badge tone="gray">No</Badge>;
    }
    if (field?.type === 'image') {
      return raw ? <img className="table-thumb" src={fileUrl(raw)} alt="" /> : '—';
    }
    if (field?.type === 'select' && col.key === 'classification') {
      const tones = { Asset: 'blue', Liability: 'amber', Equity: 'purple', Income: 'green', Expense: 'red', Shareholder: 'teal' };
      return <Badge tone={tones[raw] || 'gray'}>{raw}</Badge>;
    }
    return String(raw);
  }

  if (!canRead) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} />
        <div>
          <strong>Access denied</strong>
          <p>Your role does not allow viewing {resource.title.toLowerCase()}.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="list-page">
      <PageHeader
        title={title || resource.title}
        subtitle={subtitle || resource.description}
        eyebrow={eyebrow}
        actions={
          <>
            {headerActions}
            {canWrite && !hideNew ? (
              <Link to={createPath} className="btn btn-primary">
                <Plus size={16} /> New {resource.singular.toLowerCase()}
              </Link>
            ) : null}
          </>
        }
      />

      <div className="toolbar">
        <div className="toolbar-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={`Search ${resource.title.toLowerCase()}…`}
            aria-label="Search"
          />
        </div>
        <div className="toolbar-actions">
          {extraToolbar}
          <button
            type="button"
            className={`btn btn-secondary btn-sm ${showFilters ? 'active' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
          >
            <SlidersHorizontal size={15} /> Filters
            {activeFilterCount ? <span className="count-pill">{activeFilterCount}</span> : null}
          </button>
          <div className="btn-group">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportAs('csv')} title="Export CSV">
              <Download size={15} /> CSV
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportAs('pdf')} title="Export PDF">
              <FileText size={15} /> PDF
            </button>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setReloadKey((k) => k + 1)}
            title="Refresh"
            aria-label="Refresh list"
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {showFilters ? (
        <div className="filter-panel">
          <div className="filter-grid">
            {(resource.filters || []).map((filter) => {
              if (filter.type === 'hideZero') {
                return (
                  <label className="checkbox-row filter-check" key={filter.param}>
                    <input
                      type="checkbox"
                      checked={Boolean(filters[filter.param])}
                      onChange={(e) => updateFilter(filter.param, e.target.checked ? 1 : '')}
                    />
                    <span>{filter.label}</span>
                  </label>
                );
              }
              if (filter.type === 'ref') {
                return (
                  <label className="field" key={filter.param}>
                    <span className="field-label">{filter.label}</span>
                    <RefSelect
                      refName={filter.ref}
                      value={filters[filter.param] || null}
                      onChange={(value) => updateFilter(filter.param, value || '')}
                      placeholder={`All ${filter.label.toLowerCase()}`}
                    />
                  </label>
                );
              }
              if (filter.type === 'select') {
                return (
                  <label className="field" key={filter.param}>
                    <span className="field-label">{filter.label}</span>
                    <select
                      value={filters[filter.param] || ''}
                      onChange={(e) => updateFilter(filter.param, e.target.value)}
                    >
                      <option value="">All</option>
                      {(filter.options || []).map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              }
              return (
                <label className="field" key={filter.param}>
                  <span className="field-label">{filter.label}</span>
                  <input
                    value={filters[filter.param] || ''}
                    onChange={(e) => updateFilter(filter.param, e.target.value)}
                    placeholder={`Filter by ${filter.label.toLowerCase()}`}
                  />
                </label>
              );
            })}
            {reportMode || resource.dateField ? (
              <>
                <label className="field">
                  <span className="field-label">From date</span>
                  <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
                </label>
                <label className="field">
                  <span className="field-label">To date</span>
                  <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
                </label>
              </>
            ) : null}
            {extraFilters}
            <label className="checkbox-row filter-check">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => {
                  setIncludeArchived(e.target.checked);
                  setPage(1);
                }}
              />
              <span>Include archived</span>
            </label>
          </div>
          <div className="filter-foot">
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
              <Filter size={14} /> Reset filters
            </button>
          </div>
        </div>
      ) : null}

      <div className="table-card">
        {loading ? (
          <TableSkeleton rows={7} cols={columns.length + 1} />
        ) : error ? (
          <div className="error-panel">
            <AlertCircle size={20} />
            <div>
              <strong>Could not load records</strong>
              <p>{error.message}</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((k) => k + 1)}>
              Try again
            </button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={resourceKey === 'items' ? Package : Users}
            title="No records found"
            message={
              activeFilterCount || debouncedQuery
                ? 'Try changing or clearing the active filters.'
                : `Create your first ${resource.singular.toLowerCase()} to get started.`
            }
            action={
              canWrite && !hideNew ? (
                emptyAction || (
                  <Link to={createPath} className="btn btn-primary">
                    <Plus size={16} /> New {resource.singular.toLowerCase()}
                  </Link>
                )
              ) : null
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      className={col.sortable ? 'sortable' : ''}
                      onClick={() => col.sortable && changeSort(col.key)}
                    >
                      {col.label}
                      {sort === col.key ? <span className="sort-arrow">{dir === 'asc' ? '▲' : '▼'}</span> : null}
                    </th>
                  ))}
                  <th className="actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const target = editPath ? editPath(row) : `${listPath}/${row.id}`;
                  return (
                    <tr key={row.id} onClick={() => navigate(target)} className="clickable-row">
                      {columns.map((col) => (
                        <td key={col.key}>{cellValue(row, col)}</td>
                      ))}
                      <td className="actions-col" onClick={(e) => e.stopPropagation()}>
                        <div className="row-actions">
                          <Link to={target} className="icon-btn" title="Open">
                            <Edit3 size={15} />
                          </Link>
                          {rowActions ? rowActions(row) : null}
                          {canArchive && row.active !== false ? (
                            <button type="button" className="icon-btn danger" title="Archive" onClick={() => archive(row)}>
                              <Archive size={15} />
                            </button>
                          ) : null}
                          {canArchive && row.active === false ? (
                            <button type="button" className="icon-btn" title="Restore" onClick={() => restore(row)}>
                              <RotateCcw size={15} />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && !error && rows.length > 0 ? (
          <Pagination
            page={page}
            pages={pages}
            total={total}
            pageSize={pageSize}
            onPage={(next) => setPage(next)}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
