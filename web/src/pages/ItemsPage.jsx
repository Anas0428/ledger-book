import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Warehouse, Eye } from 'lucide-react';
import ResourceList from '../components/ResourceList.jsx';

export default function ItemsPage({ reportMode = false }) {
  const { t } = useTranslation();
  const [showCompany, setShowCompany] = useState(true);
  const [showArticle, setShowArticle] = useState(true);

  const hidden = [];
  if (!showCompany) hidden.push('brand_id');
  if (!showArticle) hidden.push('manual_code');

  return (
    <ResourceList
      resourceKey="items"
      reportMode={reportMode}
      title={reportMode ? t('layout.titleItemSearchAndRates') : undefined}
      subtitle={reportMode ? t('items.reportSubtitle') : undefined}
      eyebrow={reportMode ? t('layout.navReports') : undefined}
      hiddenColumns={hidden}
      headerActions={
        <Link to="/reports/demand" className="btn btn-secondary">
          <Warehouse size={16} />{' '}{t("items.demandList")}{' '}</Link>
      }
      extraToolbar={
        <div className="inline-toggles">
          <label className="checkbox-row compact" title={t("items.showCompanyBrandColumn")}>
            <input type="checkbox" checked={showCompany} onChange={(e) => setShowCompany(e.target.checked)} />
            <span>
              <Eye size={13} />{' '}{t("items.company")}{' '}</span>
          </label>
          <label className="checkbox-row compact" title={t("items.showArticleManualCodeColumn")}>
            <input type="checkbox" checked={showArticle} onChange={(e) => setShowArticle(e.target.checked)} />
            <span>
              <Eye size={13} />{' '}{t("items.article")}{' '}</span>
          </label>
        </div>
      }
    />
  );
}
