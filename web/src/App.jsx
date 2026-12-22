import { useTranslation } from 'react-i18next';
import { lazy } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, ScrollRestoration } from 'react-router-dom';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { MetaProvider } from './context/MetaContext.jsx';
import Layout from './components/Layout.jsx';
import BootScreen from './components/BootScreen.jsx';

// Login stays eager so the first screen paints without an extra chunk request.
import LoginPage from './pages/LoginPage.jsx';

const lazyPage = (loader) => lazy(loader);
const lazyNamed = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));

const DashboardPage = lazyPage(() => import('./pages/DashboardPage.jsx'));
const SettingsDashboardPage = lazyPage(() => import('./pages/SettingsDashboardPage.jsx'));
const ReportsPage = lazyPage(() => import('./pages/ReportsPage.jsx'));
const CustomersPage = lazyPage(() => import('./pages/CustomersPage.jsx'));
const ItemsPage = lazyPage(() => import('./pages/ItemsPage.jsx'));
const ItemFormPage = lazyPage(() => import('./pages/ItemFormPage.jsx'));
const DemandPage = lazyPage(() => import('./pages/DemandPage.jsx'));
const SearchRatePage = lazyPage(() => import('./pages/SearchRatePage.jsx'));
const GenericListPage = lazyNamed(() => import('./pages/ResourcePages.jsx'), 'GenericListPage');
const GenericFormPage = lazyNamed(() => import('./pages/ResourcePages.jsx'), 'GenericFormPage');
const AccountFormPage = lazyNamed(() => import('./pages/AccountPages.jsx'), 'AccountFormPage');
const AccountLedgerPage = lazyNamed(() => import('./pages/AccountPages.jsx'), 'AccountLedgerPage');
const UsersPage = lazyPage(() => import('./pages/UsersPage.jsx'));
const UserFormPage = lazyNamed(() => import('./pages/UsersPage.jsx'), 'UserFormPage');
const CompanyPage = lazyPage(() => import('./pages/CompanyPage.jsx'));
const MiscSettingsPage = lazyPage(() => import('./pages/MiscSettingsPage.jsx'));
const ChangePasswordPage = lazyPage(() => import('./pages/ChangePasswordPage.jsx'));
const StockAuditsPage = lazyPage(() => import('./pages/StockAuditPages.jsx'));
const StockAuditDetailPage = lazyNamed(() => import('./pages/StockAuditPages.jsx'), 'StockAuditDetailPage');
const SalesPage = lazyNamed(() => import('./pages/TradePages.jsx'), 'SalesPage');
const PurchasePage = lazyNamed(() => import('./pages/TradePages.jsx'), 'PurchasePage');
const SaleDetailPage = lazyNamed(() => import('./pages/TradePages.jsx'), 'SaleDetailPage');
const PurchaseDetailPage = lazyNamed(() => import('./pages/TradePages.jsx'), 'PurchaseDetailPage');
const GeneralLedgerPage = lazyPage(() => import('./pages/GeneralLedgerPage.jsx'));
const ChartOfAccountsPage = lazyPage(() => import('./pages/ChartOfAccountsPage.jsx'));
const ExpenseAccountsManagementPage = lazyPage(() => import('./pages/ExpenseAccountsManagementPage.jsx'));
const AuditTrailPage = lazyPage(() => import('./pages/AuditTrailPage.jsx'));
const BackupPage = lazyPage(() => import('./pages/BackupPage.jsx'));
const AccessDeniedPage = lazyNamed(() => import('./pages/ErrorPages.jsx'), 'AccessDeniedPage');
const NotFoundPage = lazyNamed(() => import('./pages/ErrorPages.jsx'), 'NotFoundPage');

function ProtectedRoute() {
  const { user, checking, bootError, bootSlow, retryBoot } = useAuth();
  if (checking || bootError) {
    return <BootScreen slow={bootSlow} error={bootError} onRetry={retryBoot} />;
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function Shell() {
  return (
    <MetaProvider>
      <Layout />
      <ScrollRestoration />
    </MetaProvider>
  );
}

function PermissionGate({ permission, children }) {
  const { has } = useAuth();
  if (!has(permission)) return <AccessDeniedPage />;
  return children;
}

function genericRoutes(resourceKey, basePath) {
  return [
    { path: basePath, element: <GenericListPage resourceKey={resourceKey} basePath={basePath} /> },
    { path: `${basePath}/new`, element: <GenericFormPage resourceKey={resourceKey} basePath={basePath} /> },
    { path: `${basePath}/:id`, element: <GenericFormPage resourceKey={resourceKey} basePath={basePath} /> },
  ];
}

function SupplierReportsRoute() {
  const { t } = useTranslation();
  return (
    <GenericListPage
      resourceKey="suppliers"
      basePath="/reports/suppliers"
      eyebrow={t('app.reports')}
      title={t('app.supplierReports')}
      subtitle={t('app.searchSuppliersByNameMobileEmailCnic')}
    />
  );
}

const children = [
  { index: true, element: <DashboardPage /> },
  { path: 'settings', element: <SettingsDashboardPage /> },

  { path: 'customers', element: <CustomersPage /> },
  { path: 'customers/new', element: <GenericFormPage resourceKey="customers" basePath="/customers" /> },
  { path: 'customers/:id', element: <GenericFormPage resourceKey="customers" basePath="/customers" /> },

  ...genericRoutes('suppliers', '/suppliers'),
  ...genericRoutes('employees', '/employees'),
  ...genericRoutes('banks', '/banks'),
  ...genericRoutes('categories', '/categories'),
  ...genericRoutes('measures', '/measures'),
  ...genericRoutes('brands', '/brands'),
  ...genericRoutes('customerGroups', '/customer-groups'),
  ...genericRoutes('supplierGroups', '/supplier-groups'),
  ...genericRoutes('sectors', '/sectors'),
  ...genericRoutes('areas', '/areas'),
  ...genericRoutes('zones', '/zones'),
  ...genericRoutes('cities', '/cities'),
  ...genericRoutes('countries', '/countries'),
  ...genericRoutes('shortcutLinks', '/shortcuts'),

  { path: 'items', element: <ItemsPage /> },
  { path: 'items/new', element: <ItemFormPage /> },
  { path: 'items/:id', element: <ItemFormPage /> },

  { path: 'stock-audits', element: <StockAuditsPage /> },
  { path: 'stock-audits/:id', element: <StockAuditDetailPage /> },

  { path: 'sales', element: <SalesPage /> },
  { path: 'sales/:id', element: <SaleDetailPage /> },
  { path: 'purchases', element: <PurchasePage /> },
  { path: 'purchases/:id', element: <PurchaseDetailPage /> },
  { path: 'general-ledger', element: <GeneralLedgerPage /> },

  { path: 'reports', element: <ReportsPage /> },
  { path: 'reports/customers', element: <CustomersPage reportMode /> },
  { path: 'reports/customers/new', element: <GenericFormPage resourceKey="customers" basePath="/reports/customers" /> },
  { path: 'reports/customers/:id', element: <GenericFormPage resourceKey="customers" basePath="/reports/customers" /> },
  {
    path: 'reports/suppliers',
    element: <SupplierReportsRoute />,
  },
  { path: 'reports/suppliers/new', element: <GenericFormPage resourceKey="suppliers" basePath="/reports/suppliers" /> },
  { path: 'reports/suppliers/:id', element: <GenericFormPage resourceKey="suppliers" basePath="/reports/suppliers" /> },
  { path: 'reports/items', element: <ItemsPage reportMode /> },
  { path: 'reports/demand', element: <DemandPage /> },
  { path: 'search-rate', element: <SearchRatePage /> },

  { path: 'accounts', element: <ChartOfAccountsPage /> },
  { path: 'accounts/new', element: <AccountFormPage basePath="/accounts" /> },
  { path: 'accounts/:id', element: <AccountLedgerPage listPath="/accounts" basePath="/accounts" /> },
  { path: 'accounts/:id/edit', element: <AccountFormPage basePath="/accounts" /> },

  { path: 'expense-accounts', element: <ExpenseAccountsManagementPage /> },
  { path: 'expense-accounts-management', element: <ExpenseAccountsManagementPage /> },
  { path: 'expense-accounts/new', element: <AccountFormPage basePath="/expense-accounts" /> },
  { path: 'expense-accounts/:id', element: <GenericFormPage resourceKey="expenseAccounts" basePath="/expense-accounts" /> },

  {
    path: 'shareholders-accounts',
    element: <GenericListPage resourceKey="shareholderAccounts" basePath="/shareholders-accounts" />,
  },
  { path: 'shareholders-accounts/new', element: <AccountFormPage basePath="/shareholders-accounts" /> },
  {
    path: 'shareholders-accounts/:id',
    element: <GenericFormPage resourceKey="shareholderAccounts" basePath="/shareholders-accounts" />,
  },

  { path: 'users', element: <UsersPage /> },
  { path: 'users/new', element: <UserFormPage /> },
  { path: 'users/:id', element: <UserFormPage /> },

  { path: 'company', element: <CompanyPage /> },
  { path: 'change-password', element: <ChangePasswordPage /> },
  { path: 'misc', element: <MiscSettingsPage /> },

  {
    path: 'audit',
    element: (
      <PermissionGate permission="audit.read">
        <AuditTrailPage />
      </PermissionGate>
    ),
  },
  {
    path: 'backup',
    element: (
      <PermissionGate permission="backup.read">
        <BackupPage />
      </PermissionGate>
    ),
  },
  { path: '*', element: <NotFoundPage /> },
];

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <ProtectedRoute />,
    children: [{ element: <Shell />, children }],
  },
]);

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <RouterProvider router={router} />
        <SpeedInsights />
      </ToastProvider>
    </AuthProvider>
  );
}
