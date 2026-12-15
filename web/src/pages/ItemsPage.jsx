import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Warehouse, Eye } from 'lucide-react';
import ResourceList from '../components/ResourceList.jsx';

export default function ItemsPage({ reportMode = false }) {
  const [showCompany, setShowCompany] = useState(true);
  const [showArticle, setShowArticle] = useState(true);

  const hidden = [];
  if (!showCompany) hidden.push('brand_id');
  if (!showArticle) hidden.push('manual_code');

  return (
    <ResourceList
      resourceKey="items"
      reportMode={reportMode}
      title={reportMode ? 'Item search & rates' : 'Items'}
      subtitle={
        reportMode
          ? 'Filter item records by category, company, article, name, barcode and custom fields. Zero-stock hiding is available under Filters.'
          : undefined
      }
      eyebrow={reportMode ? 'Reports' : undefined}
      hiddenColumns={hidden}
      headerActions={
        <Link to="/reports/demand" className="btn btn-secondary">
          <Warehouse size={16} /> Demand list
        </Link>
      }
      extraToolbar={
        <div className="inline-toggles">
          <label className="checkbox-row compact" title="Show company / brand column">
            <input type="checkbox" checked={showCompany} onChange={(e) => setShowCompany(e.target.checked)} />
            <span>
              <Eye size={13} /> Company
            </span>
          </label>
          <label className="checkbox-row compact" title="Show article / manual code column">
            <input type="checkbox" checked={showArticle} onChange={(e) => setShowArticle(e.target.checked)} />
            <span>
              <Eye size={13} /> Article
            </span>
          </label>
        </div>
      }
    />
  );
}
