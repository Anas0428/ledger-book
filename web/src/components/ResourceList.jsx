import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  Download,
  Edit3,
  FileText,
  Filter,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { api, download, queryString, fileUrl } from '../api.js';
import { useMeta } from '../context/MetaContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatDate, formatMoney, formatPercent, formatQty, firstOfMonthInput } from '../utils.js';
import { prefersReducedMotion } from '../hooks/useReducedMotion.js';
import PageHeader from './PageHeader.jsx';
import Pagination from './Pagination.jsx';
import EmptyState from './EmptyState.jsx';
import Badge from './Badge.jsx';
import RefSelect from './RefSelect.jsx';
import Modal from './Modal.jsx';
import { TableSkeleton } from './Loading.jsx';
import { PERSON_ROLE_LABELS, PERSON_ROLE_TONES } from '../personRoles.js';
import { useMetaT } from '../i18n/meta.js';

function useDelayedFlag(value, delay = 140) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!value) {
      setShown(false);
      return undefined;
    }
    const timer = setTimeout(() => setShown(true), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return shown;
}

function collapseRow(tr) {
  if (!tr || prefersReducedMotion()) return Promise.resolve();
  const height = tr.getBoundingClientRect().height;
  for (const cell of tr.querySelectorAll('td')) {
    cell.style.paddingTop = '0';
    cell.style.paddingBottom = '0';
    cell.style.overflow = 'hidden';
  }
  const animation = tr.animate(
    [
      { height: `${height}px`, opacity: 1 },
      { height: '0px', opacity: 0 },
    ],
    { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
  return animation.finished.catch(() => {});
}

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
  const { t } = useTranslation();
  const mt = useMetaT();
  const { getResource, settings } = useMeta();
  const { has } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const resource = getResource(resourceKey);
  const filterKeys = useMemo(() => (resource?.filters || []).map((filter) => filter.param), [resource]);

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
  const [confirmArchive, setConfirmArchive] = useState(null);
  const [urlReady, setUrlReady] = useState(false);
  const onQueryRef = useRef(onQueryChange);
  onQueryRef.current = onQueryChange;

  // Restore state from the URL so returning from a detail page keeps filters/page/sort.
  useEffect(() => {
    if (!resource) return;
    setPageSize(Number(searchParams.get('pageSize')) || resource.pageSize || 20);
    setSort(searchParams.get('sort') || resource.defaultSort || 'id');
    setDir(searchParams.get('dir') || resource.defaultDir || 'desc');
    const nextFilters = { ...defaultFilters };
    let hasFilter = false;
    for (const key of filterKeys) {
      const value = searchParams.get(`f_${key}`);
      if (value !== null && value !== '') {
        nextFilters[key] = value;
        hasFilter = true;
      }
    }
    setFilters(nextFilters);
    const initialQuery = searchParams.get('q') || '';
    setQuery(initialQuery);
    setDebouncedQuery(initialQuery.trim());
    setFrom(searchParams.get('from') || (reportMode ? firstOfMonthInput() : ''));
    setTo(searchParams.get('to') || '');
    setIncludeArchived(searchParams.get('archived') === '1');
    setPage(Number(searchParams.get('page')) || 1);
    setShowFilters(reportMode || hasFilter);
    setUrlReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resourceKey, resource?.pageSize]);

  useEffect(() => {
    if (!resource || !urlReady) return;
    const next = new URLSearchParams();
    if (debouncedQuery) next.set('q', debouncedQuery);
    if (page > 1) next.set('page', String(page));
    if (pageSize !== (resource.pageSize || 20)) next.set('pageSize', String(pageSize));
    if (sort !== (resource.defaultSort || 'id')) next.set('sort', sort);
    if (dir !== (resource.defaultDir || 'desc')) next.set('dir', dir);
    if (includeArchived) next.set('archived', '1');
    if (from) next.set('from', from);
    if (to) next.set('to', to);
    for (const key of filterKeys) {
      const value = filters[key];
      if (value !== '' && value !== null && value !== undefined && value !== false) {
        next.set(`f_${key}`, String(value));
      }
    }
    setSearchParams(next, { replace: true });
  }, [
    urlReady,
    debouncedQuery,
    page,
    pageSize,
    sort,
    dir,
    includeArchived,
    from,
    to,
    filters,
    filterKeys,
    resource,
    setSearchParams,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 180);
    return () => clearTimeout(timer);
  }, [query]);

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
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api(`/${resourceKey}${queryString(params)}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setRows(data.rows);
        setTotal(data.total);
        setPages(data.pages);
        setPage(data.page);
        const { page: _p, pageSize: _ps, sort: _s, dir: _d, ...queryForParent } = params;
        onQueryRef.current?.(queryForParent);
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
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
          label: col === 'display_name' ? t('list.name') : mt(field?.label) || col,
          field,
          sortable: resource.sortable?.includes(col),
        };
      });
  }, [resource, hiddenColumns, t, mt]);

  const initialLoading = loading && rows.length === 0;
  const showSkeleton = useDelayedFlag(initialLoading, 140);
  const isRefreshing = loading && rows.length > 0;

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

  const entitySingular = mt(resource.singular).toLowerCase();
  const entityTitle = mt(resource.title).toLowerCase();

  async function exportAs(format) {
    try {
      const exportParams = { ...params, format };
      delete exportParams.page;
      const count = await download(`/${resourceKey}/export${queryString(exportParams)}`, `${resourceKey}.${format}`);
      notify(t('list.recordsExported', { count: count.toLocaleString() }));
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function archive(row) {
    setConfirmArchive(null);
    const previousRows = rows;
    const previousTotal = total;
    const tr = document.querySelector(`tr[data-row-id="${row.id}"]`);
    const request = api(`/${resourceKey}/${row.id}`, { method: 'DELETE' }).then(
      () => null,
      (err) => err,
    );
    await collapseRow(tr);
    if (includeArchived) {
      setRows((current) => current.map((item) => (item.id === row.id ? { ...item, active: false } : item)));
    } else {
      setRows((current) => current.filter((item) => item.id !== row.id));
      setTotal((current) => Math.max(0, current - 1));
      if (rows.length === 1 && page > 1) setPage(page - 1);
    }
    const failure = await request;
    if (failure) {
      setRows(previousRows);
      setTotal(previousTotal);
      notify(failure.message, 'error');
    } else {
      notify(t('list.entityArchived', { entity: entitySingular }));
    }
  }

  async function restore(row) {
    const previousRows = rows;
    setRows((current) => current.map((item) => (item.id === row.id ? { ...item, active: true } : item)));
    try {
      await api(`/${resourceKey}/${row.id}/restore`, { method: 'POST' });
      notify(t('list.entityRestored', { entity: entitySingular }));
    } catch (err) {
      setRows(previousRows);
      notify(err.message, 'error');
    }
  }

  function cellValue(row, col, target) {
    const field = col.field;
    const raw = row[col.key];
    if (col.key === 'display_name') {
      const personCode = row.person_code || row.manual_code || row.employee_code;
      return (
        <div className="primary-cell">
          <Link to={target} className="primary-link" onClick={(e) => e.stopPropagation()}>
            {row.display_name || '—'}
          </Link>
          {personCode ? <small>{personCode}</small> : null}
          {row.person_roles?.length > 1 ? (
            <span className="person-role-chips" aria-label={t('list.linkedRoles', { roles: row.person_roles.map((role) => mt(PERSON_ROLE_LABELS[role] || role)).join(', ') })}>
              {row.person_roles.map((role) => (
                <Badge key={role} tone={PERSON_ROLE_TONES[role] || 'gray'}>
                  {mt(PERSON_ROLE_LABELS[role] || role)}
                </Badge>
              ))}
            </span>
          ) : null}
        </div>
      );
    }
    if (field?.type === 'ref') return row[`${col.key}_label`] || '—';
    if (raw === null || raw === undefined || raw === '') return '—';
    if (field?.type === 'money') return formatMoney(raw, settings.currency || 'PKR');
    if (field?.type === 'qty') {
      const low = col.key === 'stock_qty' && row.min_qty > 0 && Number(raw) <= Number(row.min_qty);
      if (!low) return formatQty(raw);
      return (
        <span
          className="text-warning strong"
          title={t('list.stockBelowMinimumTitle', { qty: formatQty(raw), min: formatQty(row.min_qty) })}
        >
          {formatQty(raw)}
          <span className="sr-only">{' '}{t("list.atOrBelowMinimumOf")}{' '}{formatQty(row.min_qty)}</span>
        </span>
      );
    }
    if (field?.type === 'percent') return formatPercent(raw);
    if (field?.type === 'date') return formatDate(raw);
    if (field?.type === 'boolean') {
      return raw ? <Badge tone="green">{t("list.yes")}</Badge> : <Badge tone="gray">{t("list.no")}</Badge>;
    }
    if (field?.type === 'image') {
      return raw ? (
        <img className="table-thumb" src={fileUrl(raw)} alt="" loading="lazy" decoding="async" width="40" height="40" />
      ) : (
        '—'
      );
    }
    if (field?.type === 'select' && col.key === 'classification') {
      const tones = { Asset: 'blue', Liability: 'amber', Equity: 'purple', Income: 'green', Expense: 'red', Shareholder: 'teal' };
      return <Badge tone={tones[raw] || 'gray'}>{mt(raw)}</Badge>;
    }
    return String(raw);
  }

  if (!canRead) {
    return (
      <div className="error-panel">
        <AlertCircle size={20} aria-hidden="true" />
        <div>
          <strong>{t("list.accessDenied")}</strong>
          <p>{t("list.yourRoleDoesNotAllowViewing")}{' '}{entityTitle}.</p>
        </div>
      </div>
    );
  }

  const rowLabel = (row) => row.display_name || `${mt(resource.singular)} #${row.id}`;

  return (
    <div className="list-page">
      <PageHeader
        title={title || mt(resource.title)}
        subtitle={subtitle || mt(resource.description)}
        eyebrow={eyebrow}
        actions={
          <>
            {headerActions}
            {canWrite && !hideNew ? (
              <Link to={createPath} className="btn btn-primary">
                <Plus size={16} aria-hidden="true" />{' '}{t("list.new")}{' '}{entitySingular}
              </Link>
            ) : null}
          </>
        }
      />

      <div className="toolbar">
        <div className="toolbar-search">
          <Search size={16} aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={t('list.searchEntityPlaceholder', { entity: entityTitle })}
            aria-label={t("list.search")}
          />
        </div>
        <div className="toolbar-actions">
          {extraToolbar}
          <button
            type="button"
            className={`btn btn-secondary btn-sm ${showFilters ? 'active' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />{' '}{t("list.filters")}{' '}{activeFilterCount ? <span className="count-pill">{activeFilterCount}</span> : null}
          </button>
          <div className="btn-group">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportAs('csv')} title={t("list.exportCsv")}>
              <Download size={15} aria-hidden="true" />{' '}{t("list.csv")}{' '}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportAs('pdf')} title={t("list.exportPdf")}>
              <FileText size={15} aria-hidden="true" />{' '}{t("list.pdf")}{' '}</button>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setReloadKey((k) => k + 1)}
            title={t("list.refresh")}
            aria-label={t("list.refreshList")}
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} aria-hidden="true" />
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
                    <span>{mt(filter.label)}</span>
                  </label>
                );
              }
              if (filter.type === 'ref') {
                return (
                  <label className="field" key={filter.param}>
                    <span className="field-label">{mt(filter.label)}</span>
                    <RefSelect
                      refName={filter.ref}
                      value={filters[filter.param] || null}
                      onChange={(value) => updateFilter(filter.param, value || '')}
                      placeholder={t('list.allEntities', { entity: mt(filter.label).toLowerCase() })}
                    />
                  </label>
                );
              }
              if (filter.type === 'select') {
                return (
                  <label className="field" key={filter.param}>
                    <span className="field-label">{mt(filter.label)}</span>
                    <select
                      value={filters[filter.param] || ''}
                      onChange={(e) => updateFilter(filter.param, e.target.value)}
                    >
                      <option value="">{t("list.all")}</option>
                      {(filter.options || []).map((option) => (
                        <option key={option} value={option}>
                          {mt(option)}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              }
              return (
                <label className="field" key={filter.param}>
                  <span className="field-label">{mt(filter.label)}</span>
                  <input
                    value={filters[filter.param] || ''}
                    onChange={(e) => updateFilter(filter.param, e.target.value)}
                    placeholder={t('list.filterBy', { label: mt(filter.label).toLowerCase() })}
                  />
                </label>
              );
            })}
            {reportMode || resource.dateField ? (
              <>
                <label className="field">
                  <span className="field-label">{t("list.fromDate")}</span>
                  <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
                </label>
                <label className="field">
                  <span className="field-label">{t("list.toDate")}</span>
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
              <span>{t("list.includeArchived")}</span>
            </label>
          </div>
          <div className="filter-foot">
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
              <Filter size={14} aria-hidden="true" />{' '}{t("list.resetFilters")}{' '}</button>
          </div>
        </div>
      ) : null}

      <div className={`table-card ${isRefreshing ? 'is-refreshing' : ''}`} aria-busy={loading}>
        {showSkeleton ? (
          <TableSkeleton rows={7} cols={columns.length + 1} />
        ) : error ? (
          <div className="error-panel">
            <AlertCircle size={20} aria-hidden="true" />
            <div>
              <strong>{t("list.couldNotLoadRecords")}</strong>
              <p>{error.message}</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((k) => k + 1)}>{t("list.tryAgain")}{' '}</button>
          </div>
        ) : initialLoading ? (
          <div className="table-card-placeholder" aria-hidden="true" />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={resourceKey === 'items' ? Package : Users}
            title={t("list.noRecordsFound")}
            message={
              activeFilterCount || debouncedQuery
                ? t('list.tryChangingFilters')
                : t('list.createFirstEntity', { entity: entitySingular })
            }
            action={
              canWrite && !hideNew ? (
                emptyAction || (
                  <Link to={createPath} className="btn btn-primary">
                    <Plus size={16} aria-hidden="true" />{' '}{t("list.new")}{' '}{entitySingular}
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
                      aria-sort={sort === col.key ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    >
                      {col.sortable ? (
                        <button type="button" className="sort-btn" onClick={() => changeSort(col.key)}>
                          {col.label}
                          {sort === col.key ? <span className="sort-arrow">{dir === 'asc' ? '↑' : '↓'}</span> : null}
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  ))}
                  <th className="actions-col">{t("list.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const target = editPath ? editPath(row) : `${listPath}/${row.id}`;
                  return (
                    <tr key={row.id} data-row-id={row.id} onClick={() => navigate(target)} className="clickable-row">
                      {columns.map((col) => (
                        <td key={col.key}>{cellValue(row, col, target)}</td>
                      ))}
                      <td className="actions-col" onClick={(e) => e.stopPropagation()}>
                        <div className="row-actions">
                          <Link to={target} className="icon-btn" title={t("list.open")} aria-label={t('list.openItem', { name: rowLabel(row) })}>
                            <Edit3 size={15} aria-hidden="true" />
                          </Link>
                          {rowActions ? rowActions(row) : null}
                          {canArchive && row.active !== false ? (
                            <button
                              type="button"
                              className="icon-btn danger"
                              title={t("list.archive")}
                              aria-label={t('list.archiveItem', { name: rowLabel(row) })}
                              onClick={() => setConfirmArchive(row)}
                            >
                              <Archive size={15} aria-hidden="true" />
                            </button>
                          ) : null}
                          {canArchive && row.active === false ? (
                            <button
                              type="button"
                              className="icon-btn"
                              title={t("list.restore")}
                              aria-label={t('list.restoreItem', { name: rowLabel(row) })}
                              onClick={() => restore(row)}
                            >
                              <RotateCcw size={15} aria-hidden="true" />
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

      {confirmArchive ? (
        <Modal
          title={t('list.archiveThisEntity', { entity: entitySingular })}
          subtitle={rowLabel(confirmArchive)}
          onClose={() => setConfirmArchive(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmArchive(null)} data-autofocus>{t("list.keepIt")}{' '}</button>
              <button type="button" className="btn btn-danger" onClick={() => archive(confirmArchive)}>{t("list.archive")}{' '}</button>
            </>
          }
        >
          <p>{t('list.archiveBody', { entity: entitySingular })}</p>
        </Modal>
      ) : null}
    </div>
  );
}
