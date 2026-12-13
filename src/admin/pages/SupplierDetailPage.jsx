import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2, Trash2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { Field, TextInput, SelectInput } from '../components/FormFields.jsx';
import { Badge } from '../components/StatusBadge.jsx';
import {
  BUSINESS_TYPE_LABEL, IDENTITY_STATUS, GOVERNMENT_REGISTRATION_STATUS, LICENCE_STATUS,
  PARTNERSHIP_STATUS, PUBLICATION_ELIGIBILITY, MODERATION_STATE,
  SOURCE_TYPE_LABEL, ACCESSIBILITY_STATUS_LABEL, VERIFICATION_METHOD_LABEL,
  toOptions,
} from './supplierEnums.js';

const BUSINESS_TYPE_OPTIONS = toOptions(BUSINESS_TYPE_LABEL);
const IDENTITY_STATUS_OPTIONS = toOptions(IDENTITY_STATUS);
const GOVERNMENT_REGISTRATION_STATUS_OPTIONS = toOptions(GOVERNMENT_REGISTRATION_STATUS);
const LICENCE_STATUS_OPTIONS = toOptions(LICENCE_STATUS);
const PARTNERSHIP_STATUS_OPTIONS = toOptions(PARTNERSHIP_STATUS);
const PUBLICATION_ELIGIBILITY_OPTIONS = toOptions(PUBLICATION_ELIGIBILITY);
const MODERATION_STATE_OPTIONS = toOptions(MODERATION_STATE);
const SOURCE_TYPE_OPTIONS = toOptions(SOURCE_TYPE_LABEL);
const ACCESSIBILITY_STATUS_OPTIONS = toOptions(ACCESSIBILITY_STATUS_LABEL);
const VERIFICATION_METHOD_OPTIONS = toOptions(VERIFICATION_METHOD_LABEL);

const BLANK_EVIDENCE_FORM = {
  sourceType: 'official_business_website', sourceName: '', sourceUrl: '',
  observationDate: new Date().toISOString().slice(0, 10),
  accessibilityStatus: 'accessible', verificationMethod: 'direct_page_inspection', evidenceNotes: '',
};

export function SupplierDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useAdmin();

  const [state, setState] = useState('loading');
  const [supplier, setSupplier] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);

  const [publishBusy, setPublishBusy] = useState(false);

  const [evidenceMode, setEvidenceMode] = useState('existing'); // 'existing' | 'new'
  const [evidenceId, setEvidenceId] = useState('');
  const [evidenceForm, setEvidenceForm] = useState(BLANK_EVIDENCE_FORM);
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [evidenceError, setEvidenceError] = useState('');
  const [detachTarget, setDetachTarget] = useState(null);
  const [detachBusy, setDetachBusy] = useState(false);

  const load = useCallback(() => {
    setState('loading');
    adminApi.getAdminSupplier(id)
      .then((s) => {
        setSupplier(s);
        setForm({
          canonicalName: s.canonicalName,
          businessType: s.businessType,
          location: { province: s.location?.province || '', district: s.location?.district || '', locality: s.location?.locality || '' },
          officialWebsite: s.officialWebsite || '',
          identityStatus: s.identityStatus,
          governmentRegistrationStatus: s.governmentRegistrationStatus,
          licenceStatus: s.licenceStatus,
          partnershipStatus: s.partnershipStatus,
          publicationEligibility: s.publicationEligibility,
          moderationState: s.moderationState,
          internalNotes: s.internalNotes || '',
          licenceIdentifiers: s.licenceIdentifiers || [],
        });
        setState('ready');
      })
      .catch(() => setState('error'));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading supplier…" />;
  if (state === 'error' || !supplier) {
    return <AdminState icon={AlertCircle} title="Couldn't load this supplier" actions={<button type="button" className="btn btn-ghost btn-sm" onClick={load}>Try again</button>} />;
  }

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setLocation = (key, value) => setForm((f) => ({ ...f, location: { ...f.location, [key]: value } }));

  const setLicenceIdentifier = (index, key, value) => {
    setForm((f) => ({
      ...f,
      licenceIdentifiers: f.licenceIdentifiers.map((li, i) => (i === index ? { ...li, [key]: value } : li)),
    }));
  };
  const addLicenceIdentifier = () => {
    setForm((f) => ({ ...f, licenceIdentifiers: [...f.licenceIdentifiers, { value: '', sourceLabel: '' }] }));
  };
  const removeLicenceIdentifier = (index) => {
    setForm((f) => ({ ...f, licenceIdentifiers: f.licenceIdentifiers.filter((_, i) => i !== index) }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors([]);
    try {
      const updated = await adminApi.updateSupplier(id, {
        ...form,
        licenceIdentifiers: form.licenceIdentifiers
          .filter((li) => li.value.trim() && li.sourceLabel.trim())
          .map((li) => ({ value: li.value.trim(), sourceLabel: li.sourceLabel.trim(), evidenceRef: li.evidenceRef || null })),
      });
      setSupplier(updated);
      notify('Supplier updated.');
    } catch (err) {
      setErrors(err.errors?.length ? err.errors.map((e2) => e2.message || JSON.stringify(e2)) : [err.message || 'Could not update this supplier.']);
    } finally {
      setSaving(false);
    }
  };

  const canPublish = supplier.moderationState === 'approved';

  const togglePublish = async () => {
    setPublishBusy(true);
    try {
      const updated = await adminApi.setSupplierPublished(id, !supplier.isPublished);
      setSupplier(updated);
      notify(updated.isPublished ? 'Supplier published.' : 'Supplier unpublished.');
    } catch (err) {
      notify(err.message || 'Could not change publication status.', { tone: 'error' });
    } finally {
      setPublishBusy(false);
    }
  };

  const attachExisting = async (e) => {
    e.preventDefault();
    if (!evidenceId.trim()) { setEvidenceError('Enter an evidence id.'); return; }
    setEvidenceBusy(true);
    setEvidenceError('');
    try {
      const res = await adminApi.attachSupplierEvidence(id, { evidenceId: evidenceId.trim() });
      setSupplier(res.supplier);
      setEvidenceId('');
      notify('Evidence attached.');
    } catch (err) {
      setEvidenceError(err.message || 'Could not attach that evidence.');
    } finally {
      setEvidenceBusy(false);
    }
  };

  const createAndAttach = async (e) => {
    e.preventDefault();
    setEvidenceBusy(true);
    setEvidenceError('');
    try {
      const res = await adminApi.attachSupplierEvidence(id, { newEvidence: evidenceForm });
      setSupplier(res.supplier);
      setEvidenceForm(BLANK_EVIDENCE_FORM);
      notify('Evidence created and attached.');
    } catch (err) {
      setEvidenceError(err.errors?.length ? err.errors.map((e2) => e2.message || JSON.stringify(e2)).join(' ') : (err.message || 'Could not create this evidence.'));
    } finally {
      setEvidenceBusy(false);
    }
  };

  const confirmDetach = async () => {
    if (!detachTarget) return;
    setDetachBusy(true);
    try {
      const updated = await adminApi.detachSupplierEvidence(id, detachTarget._id);
      setSupplier(updated);
      setDetachTarget(null);
      notify('Evidence detached (the evidence record itself was not deleted).');
    } catch (err) {
      notify(err.message || 'Could not detach this evidence.', { tone: 'error' });
    } finally {
      setDetachBusy(false);
    }
  };

  const identityEntry = IDENTITY_STATUS[supplier.identityStatus];
  const governmentEntry = GOVERNMENT_REGISTRATION_STATUS[supplier.governmentRegistrationStatus];
  const licenceEntry = LICENCE_STATUS[supplier.licenceStatus];
  const partnershipEntry = PARTNERSHIP_STATUS[supplier.partnershipStatus];
  const moderationEntry = MODERATION_STATE[supplier.moderationState];

  return (
    <div className="admin-page">
      <h1>{supplier.canonicalName}</h1>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <h2>Current status at a glance</h2>
        <p className="admin-muted">
          These five statuses are tracked independently. None of them is inferred from another — a PATO listing or a
          live official website never, by itself, changes government registration or licence status.
        </p>
        <div className="admin-form-grid">
          <div><strong>Identity</strong><div><Badge tone={identityEntry?.tone}>{identityEntry?.label}</Badge></div></div>
          <div><strong>Government registration</strong><div><Badge tone={governmentEntry?.tone}>{governmentEntry?.label}</Badge></div></div>
          <div><strong>Licence</strong><div><Badge tone={licenceEntry?.tone}>{licenceEntry?.label}</Badge></div></div>
          <div><strong>Partnership</strong><div><Badge tone={partnershipEntry?.tone}>{partnershipEntry?.label}</Badge></div></div>
          <div><strong>Moderation</strong><div><Badge tone={moderationEntry?.tone}>{moderationEntry?.label}</Badge></div></div>
          <div><strong>Published</strong><div><Badge tone={supplier.isPublished ? 'success' : 'neutral'}>{supplier.isPublished ? 'Yes' : 'No'}</Badge></div></div>
        </div>
      </div>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <h2>Publication</h2>
        <p className="admin-muted">
          {canPublish
            ? 'This supplier can be published or unpublished — moderation is approved.'
            : 'This supplier cannot be published until moderation state is "Approved" below (and saved).'}
        </p>
        <button type="button" className="btn btn-primary" onClick={togglePublish} disabled={publishBusy || (!supplier.isPublished && !canPublish)}>
          {publishBusy ? 'Working…' : supplier.isPublished ? 'Unpublish' : 'Publish'}
        </button>
      </div>

      {errors.length > 0 ? (
        <div className="admin-card" style={{ borderColor: 'var(--danger)', marginBottom: '1rem' }}>
          <ul style={{ margin: 0, color: 'var(--danger)' }}>
            {errors.map((msg, i) => <li key={i}>{msg}</li>)}
          </ul>
        </div>
      ) : null}

      <form className="admin-form" onSubmit={submit}>
        <div className="admin-form-section">Business details</div>
        <div className="admin-form-grid">
          <Field label="Canonical name" required>
            <TextInput value={form.canonicalName} onChange={(v) => set('canonicalName', v)} required />
          </Field>
          <Field label="Business type" required>
            <SelectInput value={form.businessType} onChange={(v) => set('businessType', v)} options={BUSINESS_TYPE_OPTIONS} />
          </Field>
          <Field label="Official website" hint="Empty or a well-formed http(s) URL — never fabricated.">
            <TextInput value={form.officialWebsite} onChange={(v) => set('officialWebsite', v)} />
          </Field>
        </div>

        <div className="admin-form-section">Location</div>
        <div className="admin-form-grid">
          <Field label="Province"><TextInput value={form.location.province} onChange={(v) => setLocation('province', v)} /></Field>
          <Field label="District"><TextInput value={form.location.district} onChange={(v) => setLocation('district', v)} /></Field>
          <Field label="Locality"><TextInput value={form.location.locality} onChange={(v) => setLocation('locality', v)} /></Field>
        </div>

        <div className="admin-form-section">Independent verification statuses</div>
        <p className="admin-muted">
          Set each of these only from real evidence attached below. &ldquo;Not checked&rdquo; is always an honest,
          acceptable value — never guess a status to make a record look more complete than the evidence supports.
        </p>
        <div className="admin-form-grid">
          <Field label="Identity status">
            <SelectInput aria-label="Identity status" value={form.identityStatus} onChange={(v) => set('identityStatus', v)} options={IDENTITY_STATUS_OPTIONS} />
          </Field>
          <Field label="Government registration status">
            <SelectInput value={form.governmentRegistrationStatus} onChange={(v) => set('governmentRegistrationStatus', v)} options={GOVERNMENT_REGISTRATION_STATUS_OPTIONS} />
          </Field>
          <Field label="Licence status">
            <SelectInput value={form.licenceStatus} onChange={(v) => set('licenceStatus', v)} options={LICENCE_STATUS_OPTIONS} />
          </Field>
          <Field label="Partnership status">
            <SelectInput value={form.partnershipStatus} onChange={(v) => set('partnershipStatus', v)} options={PARTNERSHIP_STATUS_OPTIONS} />
          </Field>
          <Field label="Publication eligibility">
            <SelectInput value={form.publicationEligibility} onChange={(v) => set('publicationEligibility', v)} options={PUBLICATION_ELIGIBILITY_OPTIONS} />
          </Field>
          <Field label="Moderation state" hint='Must be "Approved" before this supplier can be published.'>
            <SelectInput value={form.moderationState} onChange={(v) => set('moderationState', v)} options={MODERATION_STATE_OPTIONS} />
          </Field>
        </div>

        <div className="admin-form-section">Licence identifiers</div>
        <p className="admin-muted">
          When sources disagree on the licence number itself (e.g. Phase 10J&rsquo;s SUP-005), record every value with
          its own source label rather than picking one. This does not by itself assert current validity.
        </p>
        {form.licenceIdentifiers.map((li, i) => (
          <div key={i} className="admin-form-grid" style={{ marginBottom: '.5rem', alignItems: 'end' }}>
            <Field label="Value"><TextInput value={li.value} onChange={(v) => setLicenceIdentifier(i, 'value', v)} /></Field>
            <Field label="Source label"><TextInput value={li.sourceLabel} onChange={(v) => setLicenceIdentifier(i, 'sourceLabel', v)} /></Field>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => removeLicenceIdentifier(i)} aria-label={`Remove licence identifier ${i + 1}`}>
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-sm btn-ghost" onClick={addLicenceIdentifier}>Add licence identifier</button>

        <div className="admin-form-section">Internal notes</div>
        <Field label="Internal notes" hint="Admin-only — never returned by any public endpoint.">
          <textarea className="form-control" rows={3} value={form.internalNotes} onChange={(e) => set('internalNotes', e.target.value)} />
        </Field>

        <div className="admin-form-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin/suppliers')}>Back to suppliers</button>
        </div>
      </form>

      <div className="admin-card" style={{ marginTop: '2rem' }}>
        <h2>Source evidence ({supplier.evidenceRefs?.length || 0})</h2>
        {supplier.evidenceRefs?.length ? (
          <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 1rem' }}>
            {supplier.evidenceRefs.map((ev) => (
              <li key={ev._id} style={{ borderBottom: '1px solid var(--line, #e3ded2)', padding: '.6rem 0', display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
                <div>
                  <strong>{ev.sourceName}</strong>{' '}
                  <Badge tone="neutral">{SOURCE_TYPE_LABEL[ev.sourceType] || ev.sourceType}</Badge>{' '}
                  <Badge tone={ev.accessibilityStatus === 'accessible' ? 'success' : 'warning'}>{ACCESSIBILITY_STATUS_LABEL[ev.accessibilityStatus] || ev.accessibilityStatus}</Badge>
                  <div className="admin-muted"><a href={ev.sourceUrl} target="_blank" rel="noreferrer">{ev.sourceUrl}</a></div>
                  <div className="admin-muted">Observed {new Date(ev.observationDate).toLocaleDateString()}</div>
                </div>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDetachTarget(ev)} aria-label={`Detach ${ev.sourceName}`}>
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="admin-muted">No source evidence attached yet.</p>
        )}

        <div className="admin-form-section">Attach evidence</div>
        <div className="admin-toolbar" style={{ marginBottom: '.75rem' }}>
          <button type="button" className={`btn btn-sm ${evidenceMode === 'existing' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setEvidenceMode('existing')}>Attach existing</button>
          <button type="button" className={`btn btn-sm ${evidenceMode === 'new' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setEvidenceMode('new')}>Create new</button>
        </div>

        {evidenceError ? <div className="admin-field-error" style={{ marginBottom: '.75rem' }}>{evidenceError}</div> : null}

        {evidenceMode === 'existing' ? (
          <form onSubmit={attachExisting} className="admin-form-grid" style={{ alignItems: 'end' }}>
            <Field label="Evidence id">
              <TextInput value={evidenceId} onChange={setEvidenceId} placeholder="SourceEvidence _id" />
            </Field>
            <button type="submit" className="btn btn-primary" disabled={evidenceBusy} style={{ height: '2.4rem' }}>
              {evidenceBusy ? 'Attaching…' : 'Attach'}
            </button>
          </form>
        ) : (
          <form onSubmit={createAndAttach}>
            <div className="admin-form-grid">
              <Field label="Source type" required>
                <SelectInput value={evidenceForm.sourceType} onChange={(v) => setEvidenceForm((f) => ({ ...f, sourceType: v }))} options={SOURCE_TYPE_OPTIONS} />
              </Field>
              <Field label="Source name" required>
                <TextInput aria-label="Source name" value={evidenceForm.sourceName} onChange={(v) => setEvidenceForm((f) => ({ ...f, sourceName: v }))} required />
              </Field>
              <Field label="Source URL" required hint="Must be a real, well-formed http(s) URL that was actually opened.">
                <TextInput aria-label="Source URL" value={evidenceForm.sourceUrl} onChange={(v) => setEvidenceForm((f) => ({ ...f, sourceUrl: v }))} required pattern="https?://.*" />
              </Field>
              <Field label="Observation date" required>
                <input type="date" className="form-control" value={evidenceForm.observationDate} onChange={(e) => setEvidenceForm((f) => ({ ...f, observationDate: e.target.value }))} required />
              </Field>
              <Field label="Accessibility status" required>
                <SelectInput value={evidenceForm.accessibilityStatus} onChange={(v) => setEvidenceForm((f) => ({ ...f, accessibilityStatus: v }))} options={ACCESSIBILITY_STATUS_OPTIONS} />
              </Field>
              <Field label="Verification method" required>
                <SelectInput value={evidenceForm.verificationMethod} onChange={(v) => setEvidenceForm((f) => ({ ...f, verificationMethod: v }))} options={VERIFICATION_METHOD_OPTIONS} />
              </Field>
            </div>
            <Field label="Evidence notes">
              <textarea className="form-control" rows={2} value={evidenceForm.evidenceNotes} onChange={(e) => setEvidenceForm((f) => ({ ...f, evidenceNotes: e.target.value }))} />
            </Field>
            <button type="submit" className="btn btn-primary" disabled={evidenceBusy}>{evidenceBusy ? 'Creating…' : 'Create and attach'}</button>
          </form>
        )}
      </div>

      <ConfirmDialog
        open={!!detachTarget}
        title={`Detach "${detachTarget?.sourceName}"?`}
        body="This removes the link from this supplier. The source evidence record itself is kept, since another supplier may also reference it."
        confirmLabel="Detach"
        danger
        busy={detachBusy}
        onConfirm={confirmDetach}
        onCancel={() => setDetachTarget(null)}
      />
    </div>
  );
}
