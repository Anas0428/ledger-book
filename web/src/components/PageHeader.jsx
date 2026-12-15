import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function PageHeader({ title, subtitle, eyebrow, actions, backTo, backLabel = 'Back' }) {
  return (
    <div className="page-header">
      <div className="page-heading">
        {backTo ? (
          <Link to={backTo} className="back-link">
            <ArrowLeft size={15} /> {backLabel}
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
