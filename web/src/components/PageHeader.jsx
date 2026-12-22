import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';

export default function PageHeader({ title, subtitle, eyebrow, actions, backTo, backLabel }) {
  const { t } = useTranslation();
  const resolvedBackLabel = backLabel || t('common.back');
  return (
    <div className="page-header">
      <div className="page-heading">
        {backTo ? (
          <Link to={backTo} className="back-link">
            <ArrowLeft size={15} className="rtl-flip" /> {resolvedBackLabel}
          </Link>
        ) : null}
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </div>
  );
}
