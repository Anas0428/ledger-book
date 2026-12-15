import { Link } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import PageHeader from '../components/PageHeader.jsx';

export function AccessDeniedPage({ message = 'Your role does not allow access to this area.' }) {
  return (
    <div>
      <PageHeader title="Access denied" />
      <div className="error-panel">
        <ShieldAlert size={22} />
        <div>
          <strong>You do not have permission</strong>
          <p>{message}</p>
        </div>
        <Link to="/" className="btn btn-secondary">
          <ArrowLeft size={16} /> Dashboard
        </Link>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div>
      <PageHeader title="Page not found" subtitle="The page you requested does not exist." />
      <div className="error-panel">
        <div>
          <strong>404</strong>
          <p>Check the address or return to the dashboard.</p>
        </div>
        <Link to="/" className="btn btn-primary">
          <ArrowLeft size={16} /> Dashboard
        </Link>
      </div>
    </div>
  );
}
