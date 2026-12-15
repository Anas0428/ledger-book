import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Truck,
  Package,
  AlertTriangle,
  Wallet,
  ClipboardCheck,
  Plus,
  ArrowRight,
  History,
  Boxes,
  UserPlus,
  ReceiptText,
} from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useMeta } from '../context/MetaContext.jsx';
import { formatDateTime, formatMoney } from '../utils.js';
import { ALL_MODULES } from '../modules.js';
import PageHeader from '../components/PageHeader.jsx';
import { Spinner } from '../components/Loading.jsx';
import Badge from '../components/Badge.jsx';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

const ACTION_LABELS = {
  create: 'created',
  update: 'updated',
  archive: 'archived',
  restore: 'restored',
  login: 'signed in',
  login_failed: 'failed sign-in',
  logout: 'signed out',
  finalize: 'finalized',
  bulk_update: 'bulk updated',
  backup: 'backup created',
  stock_adjust: 'stock adjusted',
  password: 'password changed',
  balance_movement: 'account movement',
};

function entityLabel(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const ACTION_TONES = {
  create: 'green',
  update: 'blue',
  archive: 'amber',
  restore: 'teal',
  login: 'gray',
  stock_adjust: 'amber',
  finalize: 'purple',
  bulk_update: 'amber',
  backup: 'teal',
  password: 'gray',
};

export default function DashboardPage() {
  const { user, has } = useAuth();
  const { company, settings } = useMeta();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    api('/dashboard')
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err));
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="error-panel">
        <AlertTriangle size={20} />
        <div>
          <strong>Could not load the dashboard</strong>
          <p>{error.message}</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
          Retry
        </button>
      </div>
    );
  }

  if (!data) return <Spinner label="Loading dashboard…" />;

  const currency = settings.currency || 'PKR';
  const stats = [
    {
      label: 'Customers',
      value: data.counts.customers,
      icon: Users,
      tone: 'blue',
      to: '/customers',
      foot: 'Customer master',
    },
    {
      label: 'Suppliers',
      value: data.counts.suppliers,
      icon: Truck,
      tone: 'teal',
      to: '/suppliers',
      foot: 'Supplier master',
    },
    {
      label: 'Items',
      value: data.counts.items,
      icon: Package,
      tone: 'purple',
      to: '/items',
      foot: `${data.counts.low_stock} below threshold`,
    },
    {
      label: 'Inventory value',
      value: formatMoney(data.inventory_value, currency),
      icon: Wallet,
      tone: 'green',
      to: '/reports/items',
      foot: 'At purchase price',
      wide: true,
    },
    {
      label: 'Draft audits',
      value: data.counts.stock_audits_draft,
      icon: ClipboardCheck,
      tone: 'amber',
      to: '/stock-audits',
      foot: 'Awaiting finalization',
    },
  ];

  const quickModules = ALL_MODULES.filter((module) => {
    if (module.adminOnly && user?.role !== 'admin') return false;
    if (module.permission && !has(module.permission)) return false;
    return ['/customers', '/suppliers', '/items', '/stock-audits', '/accounts', '/reports/customers', '/backup', '/settings'].includes(module.to);
  }).slice(0, 8);

  return (
    <div className="dashboard">
      <PageHeader
        eyebrow={new Date().toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        title={`${greeting()}, ${data.greeting_name || user?.full_name}`}
        subtitle="Here is the current position of your local ledger."
        actions={
          <>
            <Link to="/customers/new" className="btn btn-secondary">
              <UserPlus size={16} /> New customer
            </Link>
            <Link to="/items/new" className="btn btn-primary">
              <Plus size={16} /> New item
            </Link>
          </>
        }
      />

      {data.counts.low_stock > 0 ? (
        <Link to="/reports/demand" className="alert alert-warning alert-link">
          <AlertTriangle size={18} />
          <div>
            <strong>{data.counts.low_stock} item(s) are at or below their minimum quantity.</strong>
            <p>Open the demand list to review reorder requirements.</p>
          </div>
          <ArrowRight size={18} />
        </Link>
      ) : null}

      <div className="stat-grid">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.label} to={stat.to} className={`stat-card ${stat.wide ? 'stat-wide' : ''}`}>
              <div className={`stat-icon tone-${stat.tone}`}>
                <Icon size={20} />
              </div>
              <div className="stat-copy">
                <span>{stat.label}</span>
                <strong>{typeof stat.value === 'number' ? stat.value.toLocaleString() : stat.value}</strong>
                <small>{stat.foot}</small>
              </div>
              <ArrowRight size={16} className="stat-arrow" />
            </Link>
          );
        })}
      </div>

      <div className="dashboard-columns">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Quick access</h2>
              <p>Frequently used modules from the Settings dashboard.</p>
            </div>
            <Link to="/settings" className="btn btn-ghost btn-sm">
              All settings <ArrowRight size={14} />
            </Link>
          </div>
          <div className="quick-grid">
            {quickModules.map((module) => {
              const Icon = module.icon;
              return (
                <Link key={module.to} to={module.to} className="quick-tile">
                  <span className="quick-icon">
                    <Icon size={19} />
                  </span>
                  <span>
                    <strong>{module.label}</strong>
                    <small>{module.desc}</small>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Recent activity</h2>
              <p>Latest auditable changes across the ledger.</p>
            </div>
            {has('audit.read') ? (
              <Link to="/audit" className="btn btn-ghost btn-sm">
                Audit trail <ArrowRight size={14} />
              </Link>
            ) : null}
          </div>
          {data.recent_events.length ? (
            <ul className="activity-list">
              {data.recent_events.map((event) => (
                <li key={event.id}>
                  <div className="activity-icon">
                    <History size={15} />
                  </div>
                  <div className="activity-copy">
                    <div>
                      <strong>{event.actor_name}</strong>{' '}
                      <span className="muted">{event.action_label || ACTION_LABELS[event.action] || event.action}</span>{' '}
                      <Badge tone={ACTION_TONES[event.action] || 'gray'}>{entityLabel(event.entity)}</Badge>
                    </div>
                    <small>{formatDateTime(event.at)}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="panel-empty">
              <History size={20} />
              <p>No activity yet. Start by creating a customer or item.</p>
            </div>
          )}
        </section>
      </div>

      <div className="dashboard-columns">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Shortcut links</h2>
              <p>Configured in Shortcut Links settings.</p>
            </div>
            <Link to="/shortcuts" className="btn btn-ghost btn-sm">
              Manage <ArrowRight size={14} />
            </Link>
          </div>
          <div className="shortcut-grid">
            {data.shortcuts.length ? (
              data.shortcuts.map((shortcut) => (
                <Link key={shortcut.id} to={shortcut.route} className="shortcut-chip">
                  <Boxes size={15} /> {shortcut.label}
                </Link>
              ))
            ) : (
              <p className="muted">No shortcut links configured.</p>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Company</h2>
              <p>{company?.name || data.company?.name || 'Ledger Book'}</p>
            </div>
            <Link to="/company" className="btn btn-ghost btn-sm">
              Edit profile <ArrowRight size={14} />
            </Link>
          </div>
          <div className="company-snapshot">
            <div>
              <span>Currency</span>
              <strong>{currency}</strong>
            </div>
            <div>
              <span>Locale</span>
              <strong>{settings.locale || 'en-PK'}</strong>
            </div>
            <div>
              <span>Users</span>
              <strong>{data.counts.users}</strong>
            </div>
            <div>
              <span>Categories</span>
              <strong>{data.counts.categories}</strong>
            </div>
          </div>
          <div className="hint-row">
            <ReceiptText size={15} />
            <span>All data is stored locally and works without internet access.</span>
          </div>
        </section>
      </div>
    </div>
  );
}
