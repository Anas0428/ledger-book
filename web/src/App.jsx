import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { MetaProvider } from './context/MetaContext.jsx';
import Layout from './components/Layout.jsx';
import { Spinner } from './components/Loading.jsx';

import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import SettingsDashboardPage from './pages/SettingsDashboardPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import ItemsPage from './pages/ItemsPage.jsx';
import ItemFormPage from './pages/ItemFormPage.jsx';
import DemandPage from './pages/DemandPage.jsx';
import SearchRatePage from './pages/SearchRatePage.jsx';
import { GenericListPage, GenericFormPage } from './pages/ResourcePages.jsx';
import { AccountFormPage, AccountLedgerPage } from './pages/AccountPages.jsx';
import UsersPage, { UserFormPage } from './pages/UsersPage.jsx';
import CompanyPage from './pages/CompanyPage.jsx';
import MiscSettingsPage from './pages/MiscSettingsPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import StockAuditsPage, { StockAuditDetailPage } from './pages/StockAuditPages.jsx';
import {
  SalesPage,
  PurchasePage,
  SaleDetailPage,
  PurchaseDetailPage,
} from './pages/TradePages.jsx';
import GeneralLedgerPage from './pages/GeneralLedgerPage.jsx';
import ChartOfAccountsPage from './pages/ChartOfAccountsPage.jsx';
import ExpenseAccountsManagementPage from './pages/ExpenseAccountsManagementPage.jsx';
import AuditTrailPage from './pages/AuditTrailPage.jsx';
import BackupPage from './pages/BackupPage.jsx';
import { AccessDeniedPage, NotFoundPage } from './pages/ErrorPages.jsx';

function ProtectedRoute() {
  const { user, checking } = useAuth();
  if (checking) {
    return (
      <div className="app-boot">
        <Spinner label="Starting Ledger Book…" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function Shell() {
  return (
    <MetaProvider>
      <Layout />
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
    element: (
      <GenericListPage
        resourceKey="suppliers"
        basePath="/reports/suppliers"
        eyebrow="Reports"
        title="Supplier reports"
        subtitle="Search suppliers by name, mobile, email, CNIC and city, then export the active result set."
      />
    ),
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
      </ToastProvider>
    </AuthProvider>
  );
}
