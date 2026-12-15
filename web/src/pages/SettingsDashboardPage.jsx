import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { MODULE_GROUPS } from '../modules.js';
import { useAuth } from '../context/AuthContext.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Badge from '../components/Badge.jsx';

export default function SettingsDashboardPage() {
  const { user, has } = useAuth();
  return (
    <div>
      <PageHeader
        eyebrow="Settings startup dashboard"
        title="Settings"
        subtitle="Every administrative, master-data, inventory and account module available on this workstation."
      />
      <div className="module-groups">
        {MODULE_GROUPS.map((group) => (
          <section key={group.title} className="module-group">
            <div className="module-group-head">
              <div>
                <h2>{group.title}</h2>
                <p>{group.description}</p>
              </div>
              <Badge tone="gray">{group.items.length} modules</Badge>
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
                        <strong>{item.label}</strong>
                        <small>Restricted for your role</small>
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
                      <strong>{item.label}</strong>
                      <small>{item.desc}</small>
                    </span>
                    <ArrowRight size={16} className="module-arrow" />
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
