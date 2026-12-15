import { Link } from 'react-router-dom';
import { BarChart3, Truck, Package, Warehouse, Search, ArrowRight, FileSpreadsheet, Users } from 'lucide-react';
import PageHeader from '../components/PageHeader.jsx';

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
  return (
    <div>
      <PageHeader
        eyebrow="Operational reporting"
        title="Reports"
        subtitle="Filtered lists, stock visibility and exports that reflect the active criteria."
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
                <h2>{report.title}</h2>
                <p>{report.desc}</p>
                <span className="report-link">
                  Open report <ArrowRight size={14} />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
      <div className="panel help-panel">
        <div className="panel-head">
          <div>
            <h2>Export behaviour</h2>
            <p>Exports use the current search, filters, date range and sort order.</p>
          </div>
          <BarChart3 size={20} />
        </div>
        <p className="muted">
          CSV and PDF are produced locally. The resulting file contains a record count and never silently truncates the
          matching result set. Values are encoded to reduce spreadsheet formula-injection risk.
        </p>
      </div>
    </div>
  );
}
