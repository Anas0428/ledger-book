import { useEffect, useState } from 'react';
import { MapPin, Loader2, AlertTriangle } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import ResourceList from '../components/ResourceList.jsx';
import Modal from '../components/Modal.jsx';
import RefSelect from '../components/RefSelect.jsx';

export default function CustomersPage({ reportMode = false }) {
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
        title={reportMode ? 'Customer reports' : 'Customers'}
        subtitle={
          reportMode
            ? 'Search the customer register by registration date, name, account code, CNIC, manual code, group and location.'
            : undefined
        }
        eyebrow={reportMode ? 'Reports' : undefined}
        onQueryChange={setCurrentQuery}
        reloadToken={reload}
        extraToolbar={
          has('masters.write') ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBulkOpen(true)}>
              <MapPin size={15} /> Update area/sector
            </button>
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
          notify(`${count} customer record(s) updated.`, 'success');
        }}
      />
    </>
  );
}

function BulkLocationModal({ open, filters, hasCriteria, onClose, onDone }) {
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
      title="Bulk Update Area / Sector"
      subtitle="Only customers matching the active report filters are affected."
      open={open}
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={apply}
            disabled={saving || !confirmed || (!sectorId && !areaId) || count === 0}
          >
            {saving ? <Loader2 size={16} className="spin" /> : <MapPin size={16} />}
            {saving ? 'Applying…' : 'Apply update'}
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
        <span>Matching customers</span>
        <strong>{loadingCount ? '…' : count === null ? '—' : count.toLocaleString()}</strong>
      </div>
      {!hasCriteria ? (
        <div className="alert alert-warning">
          <AlertTriangle size={17} />
          <div>
            <strong>No filters are active.</strong>
            <p>This action would update every customer record. Apply filters first where possible.</p>
          </div>
        </div>
      ) : null}
      <div className="form-grid two">
        <label className="field">
          <span className="field-label">New sector</span>
          <RefSelect refName="sectors" value={sectorId} onChange={setSectorId} placeholder="Keep current sector" allowInline />
        </label>
        <label className="field">
          <span className="field-label">New area</span>
          <RefSelect refName="areas" value={areaId} onChange={setAreaId} placeholder="Keep current area" allowInline />
        </label>
      </div>
      <label className="checkbox-row">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>
          I confirm this change will update {count === null ? 'the matching' : count.toLocaleString()} customer record(s).
          Before/after location values are written to the audit trail.
        </span>
      </label>
    </Modal>
  );
}
