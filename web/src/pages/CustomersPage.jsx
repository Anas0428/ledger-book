import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { MapPin, Loader2, AlertTriangle } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import ResourceList from '../components/ResourceList.jsx';
import Modal from '../components/Modal.jsx';
import RefSelect from '../components/RefSelect.jsx';

export default function CustomersPage({ reportMode = false }) {
  const { t } = useTranslation();
  const { has } = useAuth();
  const { notify } = useToast();
  const [currentQuery, setCurrentQuery] = useState({});
  const [bulkOpen, setBulkOpen] = useState(false);
  const [reload, setReload] = useState(0);

  const hasCriteria = Object.entries(currentQuery).some(
    ([key, value]) => key !== 'include_archived' && value !== '' && value !== null && value !== undefined && value !== false,
  );

  return (
    <>
      <ResourceList
        resourceKey="customers"
        reportMode={reportMode}
        title={reportMode ? t('layout.titleCustomerReports') : undefined}
        subtitle={reportMode ? t('customers.reportSubtitle') : undefined}
        eyebrow={reportMode ? t('layout.navReports') : undefined}
        onQueryChange={setCurrentQuery}
        reloadToken={reload}
        extraToolbar={
          has('masters.write') ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBulkOpen(true)}>
              <MapPin size={15} />{' '}{t("customers.updateAreaSector")}{' '}</button>
          ) : null
        }
      />
      <BulkLocationModal
        open={bulkOpen}
        filters={currentQuery}
        hasCriteria={hasCriteria}
        onClose={() => setBulkOpen(false)}
        onDone={(count) => {
          setBulkOpen(false);
          setReload((n) => n + 1);
          notify(t('customers.recordsUpdated', { count }), 'success');
        }}
      />
    </>
  );
}

function BulkLocationModal({ open, filters, hasCriteria, onClose, onDone }) {
  const { t } = useTranslation();
  const [sectorId, setSectorId] = useState(null);
  const [areaId, setAreaId] = useState(null);
  const [count, setCount] = useState(null);
  const [loadingCount, setLoadingCount] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setCount(null);
    setError(null);
    setConfirmed(false);
    setLoadingCount(true);
    api('/customers/bulk-location/preview', { method: 'POST', body: { filters } })
      .then((data) => active && setCount(data.count))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoadingCount(false));
    return () => {
      active = false;
    };
  }, [open, filters]);

  if (!open) return null;

  async function apply() {
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    try {
      const result = await api('/customers/bulk-location', {
        method: 'POST',
        body: {
          sector_id: sectorId,
          area_id: areaId,
          filters,
          all: !hasCriteria,
          confirm: true,
        },
      });
      onDone(result.updated);
      setSectorId(null);
      setAreaId(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={t("customers.bulkUpdateAreaSector")}
      subtitle={t("customers.onlyCustomersMatchingTheActiveReportFilters")}
      open={open}
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>{t("customers.cancel")}{' '}</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={apply}
            disabled={saving || !confirmed || (!sectorId && !areaId) || count === 0}
          >
            {saving ? <Loader2 size={16} className="spin" /> : <MapPin size={16} />}
            {saving ? t('common.saving') : t('customers.applyUpdate')}
          </button>
        </>
      }
    >
      {error ? (
        <div className="alert alert-error">
          <AlertTriangle size={17} /> {error}
        </div>
      ) : null}
      <div className="preview-count">
        <span>{t("customers.matchingCustomers")}</span>
        <strong>{loadingCount ? '…' : count === null ? '—' : count.toLocaleString()}</strong>
      </div>
      {!hasCriteria ? (
        <div className="alert alert-warning">
          <AlertTriangle size={17} />
          <div>
            <strong>{t("customers.noFiltersAreActive")}</strong>
            <p>{t("customers.thisActionWouldUpdateEveryCustomerRecord")}</p>
          </div>
        </div>
      ) : null}
      <div className="form-grid two">
        <label className="field">
          <span className="field-label">{t("customers.newSector")}</span>
          <RefSelect refName="sectors" value={sectorId} onChange={setSectorId} placeholder={t("customers.keepCurrentSector")} allowInline />
        </label>
        <label className="field">
          <span className="field-label">{t("customers.newArea")}</span>
          <RefSelect refName="areas" value={areaId} onChange={setAreaId} placeholder={t("customers.keepCurrentArea")} allowInline />
        </label>
      </div>
      <label className="checkbox-row">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>{t("customers.iConfirmThisChangeWillUpdate")}{' '}{count === null ? 'the matching' : count.toLocaleString()}{' '}{t("customers.customerRecordSBeforeAfterLocationValues")}{' '}</span>
      </label>
    </Modal>
  );
}
