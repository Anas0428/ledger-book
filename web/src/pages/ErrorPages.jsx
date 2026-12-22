import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import PageHeader from '../components/PageHeader.jsx';

export function AccessDeniedPage({ message }) {
  const { t } = useTranslation();
  const resolvedMessage = message || t('errors.roleNoAccess');
  return (
    <div>
      <PageHeader title={t("errors.accessDenied")} />
      <div className="error-panel">
        <ShieldAlert size={22} />
        <div>
          <strong>{t("errors.youDoNotHavePermission")}</strong>
          <p>{resolvedMessage}</p>
        </div>
        <Link to="/" className="btn btn-secondary">
          <ArrowLeft size={16} className="rtl-flip" />{' '}{t("errors.dashboard")}{' '}</Link>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div>
      <PageHeader title={t("errors.pageNotFound")} subtitle={t("errors.thePageYouRequestedDoesNotExist")} />
      <div className="error-panel">
        <div>
          <strong>404</strong>
          <p>{t("errors.checkTheAddressOrReturnToThe")}</p>
        </div>
        <Link to="/" className="btn btn-primary">
          <ArrowLeft size={16} className="rtl-flip" />{' '}{t("errors.dashboard")}{' '}</Link>
      </div>
    </div>
  );
}
