import { useTranslation } from 'react-i18next';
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
import { useMetaT } from '../i18n/meta.js';
import { currentLanguage } from '../i18n/index.js';

function greeting(t) {
  const hour = new Date().getHours();
  if (hour < 12) return t('dashboard.goodMorning');
  if (hour < 17) return t('dashboard.goodAfternoon');
  return t('dashboard.goodEvening');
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
  const { t } = useTranslation();
  const mt = useMetaT();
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
          <strong>{t("dashboard.couldNotLoadTheDashboard")}</strong>
          <p>{error.message}</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>{t("dashboard.retry")}{' '}</button>
      </div>
    );
  }

  if (!data) return <Spinner label={t("dashboard.loadingDashboard")} />;

  const currency = settings.currency || 'PKR';
  const stats = [
    {
      label: mt('Customers'),
      value: data.counts.customers,
      icon: Users,
      tone: 'blue',
      to: '/customers',
      foot: mt('Customer master'),
    },
    {
      label: mt('Suppliers'),
      value: data.counts.suppliers,
      icon: Truck,
      tone: 'teal',
      to: '/suppliers',
      foot: mt('Supplier master'),
    },
    {
      label: mt('Items'),
      value: data.counts.items,
      icon: Package,
      tone: 'purple',
      to: '/items',
      foot: t('dashboard.belowThreshold', { count: data.counts.low_stock }),
    },
    {
      label: mt('Inventory value'),
      value: formatMoney(data.inventory_value, currency),
      icon: Wallet,
      tone: 'green',
      to: '/reports/items',
      foot: mt('At purchase price'),
      wide: true,
    },
    {
      label: mt('Draft audits'),
      value: data.counts.stock_audits_draft,
      icon: ClipboardCheck,
      tone: 'amber',
      to: '/stock-audits',
      foot: mt('Awaiting finalization'),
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
        eyebrow={new Date().toLocaleDateString(currentLanguage() === 'ur' ? 'ur-PK' : 'en-PK', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          numberingSystem: 'latn',
        })}
        title={`${greeting(t)}, ${data.greeting_name || user?.full_name}`}
        subtitle={t("dashboard.hereIsTheCurrentPositionOfYour")}
        actions={
          <>
            <Link to="/customers/new" className="btn btn-secondary">
              <UserPlus size={16} />{' '}{t("dashboard.newCustomer")}{' '}</Link>
            <Link to="/items/new" className="btn btn-primary">
              <Plus size={16} />{' '}{t("dashboard.newItem")}{' '}</Link>
          </>
        }
      />

      {data.counts.low_stock > 0 ? (
        <Link to="/reports/demand" className="alert alert-warning alert-link">
          <AlertTriangle size={18} />
          <div>
            <strong>{data.counts.low_stock}{' '}{t("dashboard.itemSAreAtOrBelowTheir")}</strong>
            <p>{t("dashboard.openTheDemandListToReviewReorder")}</p>
          </div>
          <ArrowRight size={18} className="rtl-flip" />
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
              <ArrowRight size={16} className="stat-arrow rtl-flip" />
            </Link>
          );
        })}
      </div>

      <div className="dashboard-columns">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>{t("dashboard.quickAccess")}</h2>
              <p>{t("dashboard.frequentlyUsedModulesFromTheSettingsDashboard")}</p>
            </div>
            <Link to="/settings" className="btn btn-ghost btn-sm">{t("dashboard.allSettings")}{' '}<ArrowRight size={14} className="rtl-flip" />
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
                    <strong>{mt(module.label)}</strong>
                    <small>{mt(module.desc)}</small>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>{t("dashboard.recentActivity")}</h2>
              <p>{t("dashboard.latestAuditableChangesAcrossTheLedger")}</p>
            </div>
            {has('audit.read') ? (
              <Link to="/audit" className="btn btn-ghost btn-sm">{t("dashboard.auditTrail")}{' '}<ArrowRight size={14} className="rtl-flip" />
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
                      <span className="muted">
                        {event.action_label
                          ? mt(event.action_label)
                          : ACTION_LABELS[event.action]
                            ? mt(ACTION_LABELS[event.action])
                            : event.action}
                      </span>{' '}
                      <Badge tone={ACTION_TONES[event.action] || 'gray'}>{mt(entityLabel(event.entity))}</Badge>
                    </div>
                    <small>{formatDateTime(event.at)}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="panel-empty">
              <History size={20} />
              <p>{t("dashboard.noActivityYetStartByCreatingA")}</p>
            </div>
          )}
        </section>
      </div>

      <div className="dashboard-columns">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>{t("dashboard.shortcutLinks")}</h2>
              <p>{t("dashboard.configuredInShortcutLinksSettings")}</p>
            </div>
            <Link to="/shortcuts" className="btn btn-ghost btn-sm">{t("dashboard.manage")}{' '}<ArrowRight size={14} className="rtl-flip" />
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
              <p className="muted">{t("dashboard.noShortcutLinksConfigured")}</p>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>{t("dashboard.company")}</h2>
              <p>{company?.name || data.company?.name || 'GTEX'}</p>
            </div>
            <Link to="/company" className="btn btn-ghost btn-sm">{t("dashboard.editProfile")}{' '}<ArrowRight size={14} className="rtl-flip" />
            </Link>
          </div>
          <div className="company-snapshot">
            <div>
              <span>{t("dashboard.currency")}</span>
              <strong>{currency}</strong>
            </div>
            <div>
              <span>{t("dashboard.locale")}</span>
              <strong>{settings.locale || 'en-PK'}</strong>
            </div>
            <div>
              <span>{t("dashboard.users")}</span>
              <strong>{data.counts.users}</strong>
            </div>
            <div>
              <span>{t("dashboard.categories")}</span>
              <strong>{data.counts.categories}</strong>
            </div>
          </div>
          <div className="hint-row">
            <ReceiptText size={15} />
            <span>{t("dashboard.allDataIsStoredLocallyAndWorks")}</span>
          </div>
        </section>
      </div>
    </div>
  );
}
