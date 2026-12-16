import { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useMeta } from '../context/MetaContext.jsx';
import { api, fileUrl } from '../api.js';
import { initials } from '../utils.js';
import { useToast } from '../context/ToastContext.jsx';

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
  return 'Ledger Book';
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
      <Icon size={18} />
      <span>{item.label}</span>
    </NavLink>
  );
}

export default function Layout() {
  const { user, logout, has } = useAuth();
  const { company } = useMeta();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menu, setMenu] = useState(null);
  const [shortcuts, setShortcuts] = useState([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setSidebarOpen(false);
    setMenu(null);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    api('/shortcuts')
      .then((data) => active && setShortcuts(data.shortcuts))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [location.pathname, user?.id]);

  useEffect(() => {
    if (!menu) return undefined;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menu]);

  async function handleLogout() {
    try {
      await logout();
      navigate('/login');
    } catch (error) {
      notify(error.message, 'error');
    }
  }

  function submitSearch(event) {
    event.preventDefault();
    const q = search.trim();
    navigate(q ? `/search-rate?q=${encodeURIComponent(q)}` : '/search-rate');
  }

  return (
    <div className="app-shell">
      {sidebarOpen ? <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} /> : null}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            {company?.logo_path ? (
              <img src={fileUrl(company.logo_path)} alt="" />
            ) : (
              <BookOpen size={22} />
            )}
          </div>
          <div className="brand-copy">
            <strong>{company?.name || 'Ledger Book'}</strong>
            <span>Local business manager</span>
          </div>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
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
            <CircleHelp size={16} />
            <span>All data stays on this computer.</span>
          </div>
          <span className="version">Ledger Book v1.0</span>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn menu-btn" onClick={() => setSidebarOpen(true)} aria-label="Open navigation">
              <Menu size={20} />
            </button>
            <span className="topbar-title">{pageTitle(location.pathname)}</span>
          </div>

          <form className="topbar-search" onSubmit={submitSearch}>
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find an item by name, code or barcode…"
              aria-label="Search items"
            />
          </form>

          <div className="topbar-actions">
            <div className="dropdown-wrap">
              <button
                type="button"
                className={`btn btn-ghost btn-sm ${menu === 'shortcuts' ? 'active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu(menu === 'shortcuts' ? null : 'shortcuts');
                }}
              >
                <Link2 size={16} /> <span className="hide-sm">Shortcuts</span> <ChevronDown size={14} />
              </button>
              {menu === 'shortcuts' ? (
                <div className="dropdown-menu" onClick={(e) => e.stopPropagation()}>
                  <div className="dropdown-head">Shortcut links</div>
                  {shortcuts.length ? (
                    shortcuts.map((shortcut) => (
                      <Link key={shortcut.id} to={shortcut.route} className="dropdown-item">
                        <Link2 size={15} /> {shortcut.label}
                      </Link>
                    ))
                  ) : (
                    <div className="dropdown-empty">No shortcuts configured.</div>
                  )}
                  <Link to="/shortcuts" className="dropdown-item dropdown-link">
                    <Settings size={15} /> Manage shortcuts
                  </Link>
                </div>
              ) : null}
            </div>

            <div className="dropdown-wrap">
              <button
                type="button"
                className="user-button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu(menu === 'user' ? null : 'user');
                }}
              >
                <span className="avatar">{initials(user?.full_name)}</span>
                <span className="user-copy hide-sm">
                  <strong>{user?.full_name}</strong>
                  <small>{user?.role}</small>
                </span>
                <ChevronDown size={14} />
              </button>
              {menu === 'user' ? (
                <div className="dropdown-menu dropdown-right" onClick={(e) => e.stopPropagation()}>
                  <div className="dropdown-head">
                    {user?.full_name}
                    <span>{user?.username}</span>
                  </div>
                  <Link to="/company" className="dropdown-item">
                    <Building2 size={15} /> Company profile
                  </Link>
                  <Link to="/change-password" className="dropdown-item">
                    <KeyRound size={15} /> Change password
                  </Link>
                  {user?.role === 'admin' ? (
                    <Link to="/misc" className="dropdown-item">
                      <Settings size={15} /> Misc. settings
                    </Link>
                  ) : null}
                  <button type="button" className="dropdown-item danger" onClick={handleLogout}>
                    <LogOut size={15} /> Sign out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>

        <footer className="app-footer">
          <span>Ledger Book · local-first business management</span>
          <span>Signed in as {user?.username}</span>
        </footer>
      </div>

      <Link to="/customers/new" className="fab" title="New customer">
        <Plus size={22} />
      </Link>
    </div>
  );
}
