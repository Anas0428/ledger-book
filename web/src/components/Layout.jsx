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

const NAV_MAIN = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/suppliers', label: 'Suppliers', icon: Truck },
  { to: '/employees', label: 'Employees', icon: IdCard },
  { to: '/items', label: 'Items', icon: Package },
  { to: '/stock-audits', label: 'Stock audits', icon: ClipboardCheck },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
];

const NAV_FINANCE = [
  { to: '/sales', label: 'Sales slips', icon: FileText, permission: 'sales.read' },
  { to: '/purchases', label: 'Purchase slips', icon: FileText, permission: 'purchases.read' },
  { to: '/general-ledger', label: 'General ledger', icon: BookOpen, permission: 'ledger.read' },
  { to: '/accounts', label: 'Chart of accounts', icon: Landmark, permission: 'accounts.read' },
  { to: '/expense-accounts', label: 'Expense accounts', icon: ReceiptText, permission: 'accounts.read' },
  { to: '/search-rate', label: 'Search rate', icon: Search },
];

const TITLES = {
  '/': 'Dashboard',
  '/settings': 'Settings',
  '/customers': 'Customers',
  '/customers/new': 'New customer',
  '/suppliers': 'Suppliers',
  '/suppliers/new': 'New supplier',
  '/employees': 'Employees',
  '/employees/new': 'New employee',
  '/items': 'Items',
  '/items/new': 'New item',
  '/stock-audits': 'Stock audits',
  '/sales': 'Sales slips',
  '/purchases': 'Purchase slips',
  '/general-ledger': 'General ledger',
  '/reports': 'Reports',
  '/reports/customers': 'Customer reports',
  '/reports/suppliers': 'Supplier reports',
  '/reports/items': 'Item search',
  '/reports/demand': 'Demand list',
  '/accounts': 'Chart of accounts',
  '/accounts/new': 'New account',
  '/expense-accounts': 'Expense accounts management',
  '/expense-accounts-management': 'Expense accounts management',
  '/expense-accounts/new': 'New expense account',
  '/shareholders-accounts': 'Shareholders accounts',
  '/shareholders-accounts/new': 'New shareholder account',
  '/banks': 'Banks',
  '/banks/new': 'New bank',
  '/categories': 'Categories',
  '/categories/new': 'New category',
  '/measures': 'Measures',
  '/measures/new': 'New measure',
  '/brands': 'Brands',
  '/brands/new': 'New brand',
  '/users': 'User accounts',
  '/users/new': 'New user',
  '/company': 'Company profile',
  '/change-password': 'Change password',
  '/misc': 'Misc. settings',
  '/shortcuts': 'Shortcut links',
  '/audit': 'Audit trail',
  '/backup': 'Backup & restore',
  '/search-rate': 'Search rate',
  '/customer-groups': 'Customer groups',
  '/supplier-groups': 'Supplier groups',
  '/sectors': 'Sectors',
  '/areas': 'Areas',
  '/zones': 'Zones',
  '/cities': 'Cities',
  '/countries': 'Countries',
};

// The floating action button follows the section the user is currently in.
// Entries with `to` navigate to a dedicated create page; entries with `event`
// open the create dialog on pages that create records in a modal/inline form.
const QUICK_CREATE = {
  '/customers': { to: '/customers/new', label: 'New customer', permission: 'masters.write' },
  '/suppliers': { to: '/suppliers/new', label: 'New supplier', permission: 'masters.write' },
  '/employees': { to: '/employees/new', label: 'New employee', permission: 'masters.write' },
  '/items': { to: '/items/new', label: 'New item', permission: 'masters.write' },
  '/reports/customers': { to: '/reports/customers/new', label: 'New customer', permission: 'masters.write' },
  '/reports/suppliers': { to: '/reports/suppliers/new', label: 'New supplier', permission: 'masters.write' },
  '/reports/items': { to: '/items/new', label: 'New item', permission: 'masters.write' },
  '/banks': { to: '/banks/new', label: 'New bank', permission: 'masters.write' },
  '/categories': { to: '/categories/new', label: 'New category', permission: 'masters.write' },
  '/measures': { to: '/measures/new', label: 'New measure', permission: 'masters.write' },
  '/brands': { to: '/brands/new', label: 'New brand', permission: 'masters.write' },
  '/customer-groups': { to: '/customer-groups/new', label: 'New customer group', permission: 'masters.write' },
  '/supplier-groups': { to: '/supplier-groups/new', label: 'New supplier group', permission: 'masters.write' },
  '/sectors': { to: '/sectors/new', label: 'New sector', permission: 'masters.write' },
  '/areas': { to: '/areas/new', label: 'New area', permission: 'masters.write' },
  '/zones': { to: '/zones/new', label: 'New zone', permission: 'masters.write' },
  '/cities': { to: '/cities/new', label: 'New city', permission: 'masters.write' },
  '/countries': { to: '/countries/new', label: 'New country', permission: 'masters.write' },
  '/shortcuts': { to: '/shortcuts/new', label: 'New shortcut', permission: 'shortcuts.write' },
  '/accounts': { to: '/accounts/new', label: 'New account', permission: 'accounts.write' },
  '/expense-accounts': { to: '/expense-accounts/new', label: 'New expense account', permission: 'accounts.write' },
  '/expense-accounts-management': {
    to: '/expense-accounts/new',
    label: 'New expense account',
    permission: 'accounts.write',
  },
  '/shareholders-accounts': {
    to: '/shareholders-accounts/new',
    label: 'New shareholder account',
    permission: 'accounts.write',
  },
  '/sales': { event: 'lb:quick-create', label: 'New sale', permission: 'sales.write' },
  '/purchases': { event: 'lb:quick-create', label: 'New purchase', permission: 'purchases.write' },
  '/stock-audits': { event: 'lb:quick-create', label: 'Start stock audit', permission: 'stock.create' },
  '/general-ledger': { event: 'lb:quick-create', label: 'New voucher', permission: 'accounts.write' },
  '/users': { to: '/users/new', label: 'New user', adminOnly: true },
};

function pageTitle(pathname) {
  if (TITLES[pathname]) return TITLES[pathname];
  if (/^\/accounts\/\d+\/edit$/.test(pathname)) return 'Edit account';
  if (/^\/expense-accounts\/new$/.test(pathname)) return 'New expense account';
  if (/^\/expense-accounts\/\d+/.test(pathname)) return 'Expense account';
  if (/^\/shareholders-accounts\/new$/.test(pathname)) return 'New shareholder account';
  if (/^\/shareholders-accounts\/\d+/.test(pathname)) return 'Shareholder account';
  if (/^\/customers\/\d+/.test(pathname)) return 'Customer details';
  if (/^\/suppliers\/\d+/.test(pathname)) return 'Supplier details';
  if (/^\/employees\/\d+/.test(pathname)) return 'Employee details';
  if (/^\/items\/\d+/.test(pathname)) return 'Item details';
  if (/^\/sales\/\d+/.test(pathname)) return 'Sales slip';
  if (/^\/purchases\/\d+/.test(pathname)) return 'Purchase slip';
  if (/^\/accounts\/\d+/.test(pathname)) return 'Account ledger';
  if (/^\/users\/\d+/.test(pathname)) return 'User details';
  if (/^\/stock-audits\/\d+/.test(pathname)) return 'Stock audit';
  if (pathname.startsWith('/reports')) return 'Reports';
  return 'GTEX';
}

function NavItem({ item, onNavigate }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
      onClick={onNavigate}
    >
      <Icon size={18} aria-hidden="true" />
      <span>{item.label}</span>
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
      if (meta) meta.setAttribute('content', next === 'dark' ? '#0b1220' : '#ffffff');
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
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      title="Toggle theme"
    >
      <IconSwap show={theme === 'dark'} A={Sun} B={Moon} />
    </button>
  );
}

function TopbarSearch({ navigate, canSearchItems }) {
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
        aria-label={expanded ? 'Collapse search' : 'Expand search'}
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
        placeholder="Find an item by name, code or barcode…"
        aria-label="Search items"
        role="combobox"
        aria-expanded={showResults}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 && suggestions[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
      />
      {!showResults ? null : (
        <div className="search-suggestions" id={listId} role="listbox" aria-label="Item suggestions">
          {loading && !suggestions.length ? (
            <div className="search-suggestion-empty" role="status">
              Searching…
            </div>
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
            <div className="search-suggestion-empty">No matching items.</div>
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
          >
            Search all results for “{query.trim()}”
          </button>
        </div>
      )}
    </form>
  );
}

export default function Layout() {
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
    document.title = `${pageTitle(location.pathname)} · GTEX`;
  }, [location.pathname]);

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
      {sidebarOpen ? <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} /> : null}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            {company?.logo_path ? (
              <img src={fileUrl(company.logo_path)} alt={`${company?.name || 'GTEX'} logo`} decoding="async" />
            ) : (
              <BookOpen size={22} aria-hidden="true" />
            )}
          </div>
          <div className="brand-copy">
            <strong>{company?.name || 'GTEX'}</strong>
            <span>Local business manager</span>
          </div>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close navigation">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="nav-section">Workspace</div>
          {NAV_MAIN.map((item) => (
            <NavItem key={item.to} item={item} />
          ))}
          <div className="nav-section">Finance</div>
          {NAV_FINANCE.filter((item) => !item.permission || has(item.permission)).map((item) => (
            <NavItem key={item.to} item={item} />
          ))}
          <div className="nav-section">System</div>
          <NavItem item={{ to: '/settings', label: 'Settings', icon: Settings }} />
          {user?.role === 'admin' ? <NavItem item={{ to: '/users', label: 'User accounts', icon: UserCircle2 }} /> : null}
          {has('audit.read') ? <NavItem item={{ to: '/audit', label: 'Audit trail', icon: History }} /> : null}
          {has('backup.read') ? <NavItem item={{ to: '/backup', label: 'Backup & restore', icon: DatabaseBackup }} /> : null}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-tip">
            <CircleHelp size={16} aria-hidden="true" />
            <span>All data stays on this computer.</span>
          </div>
          <span className="version">GTEX v1.0</span>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn menu-btn" onClick={() => setSidebarOpen(true)} aria-label="Open navigation">
              <Menu size={20} aria-hidden="true" />
            </button>
            <span className="topbar-title">{pageTitle(location.pathname)}</span>
          </div>

          <TopbarSearch navigate={navigate} canSearchItems={has('items.read')} />

          <div className="topbar-actions">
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
                aria-label="Shortcut links"
                onClick={(e) => {
                  e.stopPropagation();
                  if (menu !== 'shortcuts') refreshShortcuts();
                  setMenu(menu === 'shortcuts' ? null : 'shortcuts');
                }}
              >
                <Link2 size={16} aria-hidden="true" /> <span className="hide-sm">Shortcuts</span> <ChevronDown size={14} aria-hidden="true" />
              </button>
              <OriginMenu id="shortcuts-menu" open={menu === 'shortcuts'} onClose={() => setMenu(null)}>
                <div className="dropdown-head">Shortcut links</div>
                {shortcuts.length ? (
                  shortcuts.map((shortcut) => (
                    <Link key={shortcut.id} to={shortcut.route} role="menuitem" className="dropdown-item">
                      <Link2 size={15} aria-hidden="true" /> {shortcut.label}
                    </Link>
                  ))
                ) : (
                  <div className="dropdown-empty">No shortcuts configured.</div>
                )}
                <Link to="/shortcuts" role="menuitem" className="dropdown-item dropdown-link">
                  <Settings size={15} aria-hidden="true" /> Manage shortcuts
                </Link>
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
                aria-label={`Account menu for ${user?.full_name || user?.username || 'user'}`}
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
                  <Building2 size={15} aria-hidden="true" /> Company profile
                </Link>
                <Link to="/change-password" role="menuitem" className="dropdown-item">
                  <KeyRound size={15} aria-hidden="true" /> Change password
                </Link>
                {user?.role === 'admin' ? (
                  <Link to="/misc" role="menuitem" className="dropdown-item">
                    <Settings size={15} aria-hidden="true" /> Misc. settings
                  </Link>
                ) : null}
                <button type="button" role="menuitem" className="dropdown-item danger" onClick={handleLogout}>
                  <LogOut size={15} aria-hidden="true" /> Sign out
                </button>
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
              <strong>Waking the database…</strong> first load can take a few seconds. Your page will
              appear automatically.
            </span>
          </div>
        ) : null}

        <main className="content">
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>

        <footer className="app-footer">
          <span>GTEX — local-first business management</span>
          <span>Signed in as {user?.username}</span>
        </footer>
      </div>

      {canQuickCreate ? (
        quickCreate.to ? (
          <Link to={quickCreate.to} className="fab" title={quickCreate.label} aria-label={quickCreate.label}>
            <Plus size={22} aria-hidden="true" />
          </Link>
        ) : (
          <button
            type="button"
            className="fab"
            title={quickCreate.label}
            aria-label={quickCreate.label}
            onClick={() => window.dispatchEvent(new CustomEvent(quickCreate.event))}
          >
            <Plus size={22} aria-hidden="true" />
          </button>
        )
      ) : null}
    </div>
  );
}
