import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { MODULE_GROUPS } from '../modules.js';
import { useAuth } from '../context/AuthContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Badge from '../components/Badge.jsx';
import LanguageSwitcher from '../components/LanguageSwitcher.jsx';
import { useMetaT } from '../i18n/meta.js';

export default function SettingsDashboardPage() {
  const { t } = useTranslation();
  const { user, has } = useAuth();
  const mt = useMetaT();
  return (
    <div>
      <PageHeader
        eyebrow={t("settings.settingsStartupDashboard")}
        title={t("settings.settings")}
        subtitle={t("settings.everyAdministrativeMasterDataInventoryAndAccount")}
      />
      <section className="form-card settings-language-card">
        <div className="settings-language-copy">
          <h2>{t('common.language')}</h2>
          <p>{t('settings.languageDescription')}</p>
        </div>
        <LanguageSwitcher />
      </section>
      <div className="module-groups">
        {MODULE_GROUPS.map((group) => (
          <section key={group.title} className="module-group">
            <div className="module-group-head">
              <div>
                <h2>{mt(group.title)}</h2>
                <p>{mt(group.description)}</p>
              </div>
              <Badge tone="gray">{group.items.length}{' '}{t("settings.modules")}</Badge>
            </div>
            <div className="module-grid">
              {group.items.map((item) => {
                const Icon = item.icon;
                const locked = (item.adminOnly && user?.role !== 'admin') || (item.permission && !has(item.permission));
                if (locked) {
                  return (
                    <div key={item.to} className="module-card locked" aria-disabled="true">
                      <span className="module-icon">
                        <Icon size={20} />
                      </span>
                      <span className="module-copy">
                        <strong>{mt(item.label)}</strong>
                        <small>{t("settings.restrictedForYourRole")}</small>
                      </span>
                    </div>
                  );
                }
                return (
                  <Link key={item.to} to={item.to} className="module-card">
                    <span className="module-icon">
                      <Icon size={20} />
                    </span>
                    <span className="module-copy">
                      <strong>{mt(item.label)}</strong>
                      <small>{mt(item.desc)}</small>
                    </span>
                    <ArrowRight size={16} className="module-arrow rtl-flip" />
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
