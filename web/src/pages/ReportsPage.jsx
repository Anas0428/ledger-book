import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { BarChart3, Truck, Package, Warehouse, Search, ArrowRight, FileSpreadsheet, Users } from 'lucide-react';
import PageHeader from '../components/PageHeader.jsx';
import { useMetaT } from '../i18n/meta.js';

const REPORTS = [
  {
    title: 'Customer reports',
    desc: 'Date range, name, account code, CNIC, manual code, group, city, area and sector filters. Bulk Update Area/Sector and CSV/PDF export.',
    to: '/reports/customers',
    icon: Users,
    tone: 'blue',
  },
  {
    title: 'Supplier reports',
    desc: 'Search suppliers by name, mobile, email, CNIC and city. Export the active result set to CSV or PDF.',
    to: '/reports/suppliers',
    icon: Truck,
    tone: 'teal',
  },
  {
    title: 'Item search & rates',
    desc: 'Filter by category, company/brand, article, item name, barcode, custom fields and zero-stock visibility.',
    to: '/reports/items',
    icon: Package,
    tone: 'purple',
  },
  {
    title: 'Demand list',
    desc: 'Items whose available quantity is at or below their configured minimum reorder quantity.',
    to: '/reports/demand',
    icon: Warehouse,
    tone: 'amber',
  },
  {
    title: 'Search rate',
    desc: 'Fast item lookup by name, code or barcode with purchase, sale, minimum price and margin.',
    to: '/search-rate',
    icon: Search,
    tone: 'green',
  },
  {
    title: 'Audit trail',
    desc: 'Every create, update, archive, stock movement, price change and account movement with actor and time.',
    to: '/audit',
    icon: FileSpreadsheet,
    tone: 'gray',
    permission: 'audit.read',
  },
];

export default function ReportsPage() {
  const { t } = useTranslation();
  const mt = useMetaT();
  return (
    <div>
      <PageHeader
        eyebrow={t("reports.operationalReporting")}
        title={t("reports.reports")}
        subtitle={t("reports.filteredListsStockVisibilityAndExportsThat")}
      />
      <div className="report-grid">
        {REPORTS.map((report) => {
          const Icon = report.icon;
          return (
            <Link key={report.to} to={report.to} className="report-card">
              <span className={`report-icon tone-${report.tone}`}>
                <Icon size={22} />
              </span>
              <div>
                <h2>{mt(report.title)}</h2>
                <p>{mt(report.desc)}</p>
                <span className="report-link">{t("reports.openReport")}{' '}<ArrowRight size={14} className="rtl-flip" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
      <div className="panel help-panel">
        <div className="panel-head">
          <div>
            <h2>{t("reports.exportBehaviour")}</h2>
            <p>{t("reports.exportsUseTheCurrentSearchFiltersDate")}</p>
          </div>
          <BarChart3 size={20} />
        </div>
        <p className="muted">{t("reports.csvAndPdfAreProducedLocallyThe")}{' '}</p>
      </div>
    </div>
  );
}
