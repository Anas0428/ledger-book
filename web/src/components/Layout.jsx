import { useTranslation } from 'react-i18next';
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Truck,
  IdCard,
  Package,
  ClipboardCheck,
  BarChart3,
  Landmark,
  Settings,
  History,
  DatabaseBackup,
  Search,
  BookOpen,
  FileText,
  ReceiptText,
  LogOut,
  Menu,
  X,
  ChevronDown,
  Link2,
  Building2,
  KeyRound,
  UserCircle2,
  Plus,
  CircleHelp,
  Sun,
  Moon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useMeta } from '../context/MetaContext.jsx';
import { api, fileUrl } from '../api.js';
import { initials } from '../utils.js';
import { useToast } from '../context/ToastContext.jsx';
import { prefersReducedMotion } from '../hooks/useReducedMotion.js';
import { useSlowApi } from '../hooks/useSlowApi.js';
import { useMobileTableLabels } from '../hooks/useMobileTableLabels.js';
import { PageSkeleton } from './Loading.jsx';
import { IconSwap } from './IconSwap.jsx';
import LanguageSwitcher from './LanguageSwitcher.jsx';

const NAV_MAIN = [
  { to: '/', labelKey: 'layout.navDashboard', icon: LayoutDashboard, end: true },
  { to: '/customers', labelKey: 'layout.navCustomers', icon: Users },
  { to: '/suppliers', labelKey: 'layout.navSuppliers', icon: Truck },
  { to: '/employees', labelKey: 'layout.navEmployees', icon: IdCard },
  { to: '/items', labelKey: 'layout.navItems', icon: Package },
  { to: '/stock-audits', labelKey: 'layout.navStockAudits', icon: ClipboardCheck },
  { to: '/reports', labelKey: 'layout.navReports', icon: BarChart3 },
];

const NAV_FINANCE = [
  { to: '/sales', labelKey: 'layout.navSalesSlips', icon: FileText, permission: 'sales.read' },
  { to: '/purchases', labelKey: 'layout.navPurchaseSlips', icon: FileText, permission: 'purchases.read' },
  { to: '/general-ledger', labelKey: 'layout.navGeneralLedger', icon: BookOpen, permission: 'ledger.read' },
  { to: '/accounts', labelKey: 'layout.navChartOfAccounts', icon: Landmark, permission: 'accounts.read' },
  { to: '/expense-accounts', labelKey: 'layout.navExpenseAccounts', icon: ReceiptText, permission: 'accounts.read' },
  { to: '/search-rate', labelKey: 'layout.navSearchRate', icon: Search },
];

const TITLES = {
  '/': 'layout.navDashboard',
  '/settings': 'layout.titleSettings',
  '/customers': 'layout.navCustomers',
  '/customers/new': 'layout.newCustomer',
  '/suppliers': 'layout.navSuppliers',
  '/suppliers/new': 'layout.newSupplier',
  '/employees': 'layout.navEmployees',
  '/employees/new': 'layout.newEmployee',
  '/items': 'layout.navItems',
  '/items/new': 'layout.newItem',
  '/stock-audits': 'layout.navStockAudits',
  '/sales': 'layout.navSalesSlips',
  '/purchases': 'layout.navPurchaseSlips',
  '/general-ledger': 'layout.navGeneralLedger',
  '/reports': 'layout.navReports',
  '/reports/customers': 'layout.titleCustomerReports',
  '/reports/suppliers': 'layout.titleSupplierReports',
  '/reports/items': 'layout.titleItemSearch',
  '/reports/demand': 'layout.titleDemandList',
  '/accounts': 'layout.navChartOfAccounts',
  '/accounts/new': 'layout.newAccount',
  '/expense-accounts': 'layout.titleExpenseAccountsManagement',
  '/expense-accounts-management': 'layout.titleExpenseAccountsManagement',
  '/expense-accounts/new': 'layout.newExpenseAccount',
  '/shareholders-accounts': 'layout.titleShareholdersAccounts',
  '/shareholders-accounts/new': 'layout.newShareholderAccount',
  '/banks': 'layout.navBanks',
  '/banks/new': 'layout.newBank',
  '/categories': 'layout.navCategories',
  '/categories/new': 'layout.newCategory',
  '/measures': 'layout.navMeasures',
  '/measures/new': 'layout.newMeasure',
  '/brands': 'layout.navBrands',
  '/brands/new': 'layout.newBrand',
  '/users': 'layout.navUserAccounts',
  '/users/new': 'layout.newUser',
  '/company': 'layout.titleCompanyProfile',
  '/change-password': 'layout.titleChangePassword',
  '/misc': 'layout.titleMiscSettings',
  '/shortcuts': 'layout.titleShortcutLinks',
  '/audit': 'layout.navAuditTrail',
  '/backup': 'layout.navBackupRestore',
  '/search-rate': 'layout.navSearchRate',
  '/customer-groups': 'layout.titleCustomerGroups',
  '/supplier-groups': 'layout.titleSupplierGroups',
  '/sectors': 'layout.navSectors',
  '/areas': 'layout.navAreas',
  '/zones': 'layout.navZones',
  '/cities': 'layout.navCities',
  '/countries': 'layout.navCountries',
};

// The floating action button follows the section the user is currently in.
// Entries with `to` navigate to a dedicated create page; entries with `event`
// open the create dialog on pages that create records in a modal/inline form.
const QUICK_CREATE = {
  '/customers': { to: '/customers/new', labelKey: 'layout.newCustomer', permission: 'masters.write' },
  '/suppliers': { to: '/suppliers/new', labelKey: 'layout.newSupplier', permission: 'masters.write' },
  '/employees': { to: '/employees/new', labelKey: 'layout.newEmployee', permission: 'masters.write' },
  '/items': { to: '/items/new', labelKey: 'layout.newItem', permission: 'masters.write' },
  '/reports/customers': { to: '/reports/customers/new', labelKey: 'layout.newCustomer', permission: 'masters.write' },
  '/reports/suppliers': { to: '/reports/suppliers/new', labelKey: 'layout.newSupplier', permission: 'masters.write' },
  '/reports/items': { to: '/items/new', labelKey: 'layout.newItem', permission: 'masters.write' },
  '/banks': { to: '/banks/new', labelKey: 'layout.newBank', permission: 'masters.write' },
  '/categories': { to: '/categories/new', labelKey: 'layout.newCategory', permission: 'masters.write' },
  '/measures': { to: '/measures/new', labelKey: 'layout.newMeasure', permission: 'masters.write' },
  '/brands': { to: '/brands/new', labelKey: 'layout.newBrand', permission: 'masters.write' },
  '/customer-groups': { to: '/customer-groups/new', labelKey: 'layout.newCustomerGroup', permission: 'masters.write' },
  '/supplier-groups': { to: '/supplier-groups/new', labelKey: 'layout.newSupplierGroup', permission: 'masters.write' },
  '/sectors': { to: '/sectors/new', labelKey: 'layout.newSector', permission: 'masters.write' },
  '/areas': { to: '/areas/new', labelKey: 'layout.newArea', permission: 'masters.write' },
  '/zones': { to: '/zones/new', labelKey: 'layout.newZone', permission: 'masters.write' },
  '/cities': { to: '/cities/new', labelKey: 'layout.newCity', permission: 'masters.write' },
  '/countries': { to: '/countries/new', labelKey: 'layout.newCountry', permission: 'masters.write' },
  '/shortcuts': { to: '/shortcuts/new', labelKey: 'layout.newShortcut', permission: 'shortcuts.write' },
  '/accounts': { to: '/accounts/new', labelKey: 'layout.newAccount', permission: 'accounts.write' },
  '/expense-accounts': { to: '/expense-accounts/new', labelKey: 'layout.newExpenseAccount', permission: 'accounts.write' },
  '/expense-accounts-management': {
    to: '/expense-accounts/new',
    labelKey: 'layout.newExpenseAccount',
    permission: 'accounts.write',
  },
  '/shareholders-accounts': {
    to: '/shareholders-accounts/new',
    labelKey: 'layout.newShareholderAccount',
    permission: 'accounts.write',
  },
  '/sales': { event: 'lb:quick-create', labelKey: 'layout.newSale', permission: 'sales.write' },
  '/purchases': { event: 'lb:quick-create', labelKey: 'layout.newPurchase', permission: 'purchases.write' },
  '/stock-audits': { event: 'lb:quick-create', labelKey: 'layout.startStockAudit', permission: 'stock.create' },
  '/general-ledger': { event: 'lb:quick-create', labelKey: 'layout.newVoucher', permission: 'accounts.write' },
  '/users': { to: '/users/new', labelKey: 'layout.newUser', adminOnly: true },
};

function pageTitle(pathname, t) {
  if (TITLES[pathname]) return t(TITLES[pathname]);
  if (/^\/accounts\/\d+\/edit$/.test(pathname)) return t('layout.editAccount');
  if (/^\/expense-accounts\/new$/.test(pathname)) return t('layout.newExpenseAccount');
  if (/^\/expense-accounts\/\d+/.test(pathname)) return t('layout.titleExpenseAccount');
  if (/^\/shareholders-accounts\/new$/.test(pathname)) return t('layout.newShareholderAccount');
  if (/^\/shareholders-accounts\/\d+/.test(pathname)) return t('layout.titleShareholderAccount');
  if (/^\/customers\/\d+/.test(pathname)) return t('layout.titleCustomerDetails');
  if (/^\/suppliers\/\d+/.test(pathname)) return t('layout.titleSupplierDetails');
  if (/^\/employees\/\d+/.test(pathname)) return t('layout.titleEmployeeDetails');
  if (/^\/items\/\d+/.test(pathname)) return t('layout.titleItemDetails');
  if (/^\/sales\/\d+/.test(pathname)) return t('layout.titleSalesSlip');
  if (/^\/purchases\/\d+/.test(pathname)) return t('layout.titlePurchaseSlip');
  if (/^\/accounts\/\d+/.test(pathname)) return t('layout.titleAccountLedger');
  if (/^\/users\/\d+/.test(pathname)) return t('layout.titleUserDetails');
  if (/^\/stock-audits\/\d+/.test(pathname)) return t('layout.titleStockAudit');
  if (pathname.startsWith('/reports')) return t('layout.navReports');
  return 'GTEX';
}

function NavItem({ item, onNavigate }) {
  const { t } = useTranslation();
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
      onClick={onNavigate}
    >
      <Icon size={18} aria-hidden="true" />
      <span>{t(item.labelKey)}</span>
    </NavLink>
  );
}

function OriginMenu({ id, open, children, onClose }) {
  const menuRef = useRef(null);
  useLayoutEffect(() => {
    if (!open || !menuRef.current) return;
    const menu = menuRef.current;
    const wrap = menu.parentElement;
    const trigger = wrap?.querySelector('[data-menu-trigger]');
    if (!trigger) return;
    const t = trigger.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const x = Math.min(Math.max(t.left + t.width / 2 - m.left, 8), Math.max(8, m.width - 8));
    const y = Math.max(t.top + t.height / 2 - m.top, 0);
    menu.style.setProperty('--menu-x', `${x}px`);
    menu.style.setProperty('--menu-y', `${y}px`);
    const viewport = window.innerWidth;
    const rect = menu.getBoundingClientRect();
    if (rect.left < 8) menu.style.left = `${8 - rect.left}px`;
    else if (rect.right > viewport - 8) menu.style.right = `${viewport - 8 - rect.right}px`;
    // Keep long labels from widening the layout on narrow screens.
    menu.style.maxWidth = `${viewport - 16}px`;
  }, [open]);

  if (!open) return null;
  return (
    <div
      ref={menuRef}
      id={id}
      role="menu"
      className="dropdown-menu"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose?.(true);
        }
      }}
    >
      {children}
    </div>
  );
}

function ThemeToggle() {
  const { t } = useTranslation();
  const [theme, setTheme] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );

  function toggle(event) {
    const next = theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      if (next === 'dark') document.documentElement.dataset.theme = 'dark';
      else delete document.documentElement.dataset.theme;
      try {
        localStorage.setItem('gtex.theme', next);
      } catch {
        /* storage unavailable */
      }
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', next === 'dark' ? '#000000' : '#f5f5f7');
      setTheme(next);
    };
    if (!document.startViewTransition || prefersReducedMotion()) {
      apply();
      return;
    }
    const x = event.clientX || window.innerWidth - 32;
    const y = event.clientY || 32;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const transition = document.startViewTransition(apply);
    transition.ready
      .then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          {
            duration: 420,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      })
      .catch(() => {});
  }

  return (
    <button
      type="button"
      className="icon-btn theme-toggle"
      onClick={toggle}
      aria-label={
        theme === 'dark' ? t('layout.switchToLightTheme') : t('layout.switchToDarkTheme')
      }
      title={t("layout.toggleTheme")}
    >
      <IconSwap show={theme === 'dark'} A={Sun} B={Moon} />
    </button>
  );
}

function TopbarSearch({ navigate, canSearchItems }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef(null);
  const listId = 'topbar-suggestions';

  useEffect(() => {
    const q = query.trim();
    if (!canSearchItems || q.length < 2) {
      setSuggestions([]);
      setLoading(false);
      setOpen(false);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      api(`/search/items?q=${encodeURIComponent(q)}`, { signal: controller.signal, ttl: 15_000 })
        .then((data) => {
          if (controller.signal.aborted) return;
          setSuggestions(data.items || []);
          setActive(-1);
          setOpen(true);
        })
        .catch((err) => {
          if (err?.name === 'AbortError' || controller.signal.aborted) return;
          setSuggestions([]);
          setOpen(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 160);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, canSearchItems]);

  function selectItem(item) {
    setOpen(false);
    setQuery(item.title || '');
    navigate(`/search-rate?q=${encodeURIComponent(item.title || '')}`);
  }

  function submit(event) {
    event.preventDefault();
    if (open && active >= 0 && suggestions[active]) {
      selectItem(suggestions[active]);
      return;
    }
    const q = query.trim();
    setOpen(false);
    navigate(q ? `/search-rate?q=${encodeURIComponent(q)}` : '/search-rate');
    inputRef.current?.blur();
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      if (open) {
        setOpen(false);
        return;
      }
      if (query) setQuery('');
      else {
        setExpanded(false);
        inputRef.current?.blur();
      }
      return;
    }
    if (!open || !suggestions.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    }
  }

  const showResults = open && query.trim().length >= 2;

  return (
    <form
      className={`topbar-search ${expanded || query ? 'is-expanded' : ''}`}
      role="search"
      onSubmit={submit}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setTimeout(() => setOpen(false), 120);
        }
      }}
    >
      <button
        type="button"
        className="icon-btn topbar-search-toggle"
        aria-label={expanded ? t('layout.collapseSearch') : t('layout.expandSearch')}
        aria-expanded={expanded}
        onClick={() => {
          if (query) {
            setQuery('');
            setOpen(false);
            inputRef.current?.focus();
            return;
          }
          if (expanded) {
            setExpanded(false);
            setOpen(false);
          } else {
            setExpanded(true);
            requestAnimationFrame(() => inputRef.current?.focus());
          }
        }}
      >
        <IconSwap show={expanded || Boolean(query)} A={Search} B={X} />
      </button>
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setExpanded(true);
        }}
        onFocus={() => setExpanded(true)}
        onKeyDown={onKeyDown}
        placeholder={t("layout.findAnItemByNameCodeOr")}
        aria-label={t("layout.searchItems")}
        role="combobox"
        aria-expanded={showResults}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 && suggestions[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
      />
      {!showResults ? null : (
        <div className="search-suggestions" id={listId} role="listbox" aria-label={t("layout.itemSuggestions")}>
          {loading && !suggestions.length ? (
            <div className="search-suggestion-empty" role="status">{t("layout.searching")}{' '}</div>
          ) : suggestions.length ? (
            suggestions.map((item, index) => (
              <button
                key={item.id}
                type="button"
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                className={`search-suggestion ${index === active ? 'is-active' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => selectItem(item)}
              >
                <span className="search-suggestion-main">
                  <strong>{item.title}</strong>
                  {item.manual_code || item.barcode ? (
                    <small>{[item.manual_code, item.barcode].filter(Boolean).join(' · ')}</small>
                  ) : null}
                </span>
              </button>
            ))
          ) : (
            <div className="search-suggestion-empty">{t("layout.noMatchingItems")}</div>
          )}
          <button
            type="button"
            className="search-suggestion search-suggestion-all"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const q = query.trim();
              setOpen(false);
              navigate(q ? `/search-rate?q=${encodeURIComponent(q)}` : '/search-rate');
            }}
          >{t('layout.searchAllResultsFor', { query: query.trim() })}
          </button>
        </div>
      )}
    </form>
  );
}

export default function Layout() {
  const { t } = useTranslation();
  const { user, logout, has } = useAuth();
  const { company, shortcuts, refreshShortcuts } = useMeta();
  const { notify } = useToast();
  const slowApi = useSlowApi();
  useMobileTableLabels();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menu, setMenu] = useState(null);
  const shortcutTriggerRef = useRef(null);
  const userTriggerRef = useRef(null);

  const quickCreate = QUICK_CREATE[location.pathname];
  const canQuickCreate =
    quickCreate &&
    (quickCreate.adminOnly ? user?.role === 'admin' : !quickCreate.permission || has(quickCreate.permission));

  useEffect(() => {
    setSidebarOpen(false);
    setMenu(null);
  }, [location.pathname]);

  useEffect(() => {
    document.title = `${pageTitle(location.pathname, t)} · GTEX`;
  }, [location.pathname, t]);

  useEffect(() => {
    if (!menu) return undefined;
    const close = (event) => {
      if (event?.type === 'keydown' && event.key !== 'Escape') return;
      setMenu(null);
      if (event?.type === 'keydown') {
        (menu === 'shortcuts' ? shortcutTriggerRef.current : userTriggerRef.current)?.focus();
      }
    };
    const onPointer = (event) => {
      if (event.target.closest?.('.dropdown-wrap')) return;
      close();
    };
    window.addEventListener('keydown', close);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', close);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [menu]);

  async function handleLogout() {
    try {
      await logout();
      navigate('/login');
    } catch (error) {
      notify(error.message, 'error');
    }
  }

  return (
    <div className="app-shell">
      {sidebarOpen ? <button type="button" className="sidebar-scrim" aria-label={t("layout.closeNavigation")} onClick={() => setSidebarOpen(false)} /> : null}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            {company?.logo_path ? (
              <img src={fileUrl(company.logo_path)} alt={t('layout.companyLogo', { name: company?.name || 'GTEX' })} decoding="async" />
            ) : (
              <BookOpen size={22} aria-hidden="true" />
            )}
          </div>
          <div className="brand-copy">
            <strong>{company?.name || 'GTEX'}</strong>
            <span>{t("layout.localBusinessManager")}</span>
          </div>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setSidebarOpen(false)} aria-label={t("layout.closeNavigation")}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label={t("layout.mainNavigation")}>
          <div className="nav-section">{t("layout.workspace")}</div>
          {NAV_MAIN.map((item) => (
            <NavItem key={item.to} item={item} />
          ))}
          <div className="nav-section">{t("layout.finance")}</div>
          {NAV_FINANCE.filter((item) => !item.permission || has(item.permission)).map((item) => (
            <NavItem key={item.to} item={item} />
          ))}
          <div className="nav-section">{t("layout.system")}</div>
          <NavItem item={{ to: '/settings', labelKey: 'layout.navSettings', icon: Settings }} />
          {user?.role === 'admin' ? <NavItem item={{ to: '/users', labelKey: 'layout.navUserAccounts', icon: UserCircle2 }} /> : null}
          {has('audit.read') ? <NavItem item={{ to: '/audit', labelKey: 'layout.navAuditTrail', icon: History }} /> : null}
          {has('backup.read') ? <NavItem item={{ to: '/backup', labelKey: 'layout.navBackupRestore', icon: DatabaseBackup }} /> : null}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-tip">
            <CircleHelp size={16} aria-hidden="true" />
            <span>{t("layout.allDataStaysOnThisComputer")}</span>
          </div>
          <span className="version">{t("layout.gtexV10")}</span>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn menu-btn" onClick={() => setSidebarOpen(true)} aria-label={t("layout.openNavigation")}>
              <Menu size={20} aria-hidden="true" />
            </button>
            <span className="topbar-title">{pageTitle(location.pathname, t)}</span>
          </div>

          <TopbarSearch navigate={navigate} canSearchItems={has('items.read')} />

          <div className="topbar-actions">
            <LanguageSwitcher compact />
            <ThemeToggle />

            <div className="dropdown-wrap">
              <button
                ref={shortcutTriggerRef}
                type="button"
                data-menu-trigger
                className={`btn btn-ghost btn-sm ${menu === 'shortcuts' ? 'active' : ''}`}
                aria-haspopup="menu"
                aria-expanded={menu === 'shortcuts'}
                aria-controls="shortcuts-menu"
                aria-label={t("layout.shortcutLinks")}
                onClick={(e) => {
                  e.stopPropagation();
                  if (menu !== 'shortcuts') refreshShortcuts();
                  setMenu(menu === 'shortcuts' ? null : 'shortcuts');
                }}
              >
                <Link2 size={16} aria-hidden="true" /> <span className="hide-sm">{t("layout.shortcuts")}</span> <ChevronDown size={14} aria-hidden="true" />
              </button>
              <OriginMenu id="shortcuts-menu" open={menu === 'shortcuts'} onClose={() => setMenu(null)}>
                <div className="dropdown-head">{t("layout.shortcutLinks")}</div>
                {shortcuts.length ? (
                  shortcuts.map((shortcut) => (
                    <Link key={shortcut.id} to={shortcut.route} role="menuitem" className="dropdown-item">
                      <Link2 size={15} aria-hidden="true" /> {shortcut.label}
                    </Link>
                  ))
                ) : (
                  <div className="dropdown-empty">{t("layout.noShortcutsConfigured")}</div>
                )}
                <Link to="/shortcuts" role="menuitem" className="dropdown-item dropdown-link">
                  <Settings size={15} aria-hidden="true" />{' '}{t("layout.manageShortcuts")}{' '}</Link>
              </OriginMenu>
            </div>

            <div className="dropdown-wrap">
              <button
                ref={userTriggerRef}
                type="button"
                data-menu-trigger
                className="user-button"
                aria-haspopup="menu"
                aria-expanded={menu === 'user'}
                aria-controls="user-menu"
                aria-label={t('layout.accountMenuFor', { name: user?.full_name || user?.username || t('layout.user') })}
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu(menu === 'user' ? null : 'user');
                }}
              >
                <span className="avatar" aria-hidden="true">{initials(user?.full_name)}</span>
                <span className="user-copy hide-sm">
                  <strong>{user?.full_name}</strong>
                  <small>{user?.role}</small>
                </span>
                <ChevronDown size={14} aria-hidden="true" />
              </button>
              <OriginMenu id="user-menu" open={menu === 'user'} onClose={() => setMenu(null)}>
                <div className="dropdown-head">
                  {user?.full_name}
                  <span>{user?.username}</span>
                </div>
                <Link to="/company" role="menuitem" className="dropdown-item">
                  <Building2 size={15} aria-hidden="true" />{' '}{t("layout.companyProfile")}{' '}</Link>
                <Link to="/change-password" role="menuitem" className="dropdown-item">
                  <KeyRound size={15} aria-hidden="true" />{' '}{t("layout.changePassword")}{' '}</Link>
                {user?.role === 'admin' ? (
                  <Link to="/misc" role="menuitem" className="dropdown-item">
                    <Settings size={15} aria-hidden="true" />{' '}{t("layout.miscSettings")}{' '}</Link>
                ) : null}
                <button type="button" role="menuitem" className="dropdown-item danger" onClick={handleLogout}>
                  <LogOut size={15} aria-hidden="true" />{' '}{t("layout.signOut")}{' '}</button>
              </OriginMenu>
            </div>
          </div>
        </header>

        {slowApi ? (
          <div className="wake-banner" role="status" aria-live="polite">
            <span className="wake-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>
              <strong>{t("layout.wakingTheDatabase")}</strong>{' '}{t("layout.firstLoadCanTakeAFewSeconds")}{' '}</span>
          </div>
        ) : null}

        <main className="content">
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>

        <footer className="app-footer">
          <span>{t("layout.gtexLocalFirstBusinessManagement")}</span>
          <span>{t("layout.signedInAs")}{' '}{user?.username}</span>
        </footer>
      </div>

      {canQuickCreate ? (
        quickCreate.to ? (
          <Link
            to={quickCreate.to}
            className="fab"
            title={t(quickCreate.labelKey)}
            aria-label={t(quickCreate.labelKey)}
          >
            <Plus size={22} aria-hidden="true" />
          </Link>
        ) : (
          <button
            type="button"
            className="fab"
            title={t(quickCreate.labelKey)}
            aria-label={t(quickCreate.labelKey)}
            onClick={() => window.dispatchEvent(new CustomEvent(quickCreate.event))}
          >
            <Plus size={22} aria-hidden="true" />
          </button>
        )
      ) : null}
    </div>
  );
}
