import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { PdfDownloadButton } from '../../components/PdfDownloadButton.jsx';
import { Field, SelectInput } from '../components/FormFields.jsx';
import { SUPPLIER_ENQUIRY_STATUS_LABELS, SupplierEnquiryStatusBadge } from './SupplierEnquiriesPage.jsx';

// Mirrors server/src/modules/supplier-enquiries/supplierEnquiry.model.js's
// SUPPLIER_ENQUIRY_STATUS_TRANSITIONS — UX only; the server re-validates
// every transition independently. There is deliberately no 'confirmed'
// option anywhere in this matrix.
const STATUS_TRANSITIONS = {
  pending: ['acknowledged', 'closed', 'cancelled'],
  acknowledged: ['supplier_contacted', 'closed', 'cancelled'],
  supplier_contacted: ['closed', 'cancelled'],
  closed: [],
  cancelled: [],
};

export function SupplierEnquiryDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useAdmin();

  const [state, setState] = useState('loading');
  const [enquiry, setEnquiry] = useState(null);

  const [nextStatus, setNextStatus] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submittingStatus, setSubmittingStatus] = useState(false);

  const [noteText, setNoteText] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);
  const [notifying, setNotifying] = useState(false);

  const load = () => {
    setState('loading');
    adminApi.getAdminSupplierEnquiry(id)
      .then((r) => { setEnquiry(r); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading enquiry…" />;
  if (state === 'error' || !enquiry) return <AdminState icon={AlertCircle} title="Couldn't load this enquiry" />;

  const allowedNext = STATUS_TRANSITIONS[enquiry.status] || [];

  const submitStatus = async (e) => {
    e.preventDefault();
    if (!nextStatus || !message.trim()) {
      setError('Choose a status and enter a customer-visible message.');
      return;
    }
    setError('');
    setSubmittingStatus(true);
    try {
      const updated = await adminApi.updateSupplierEnquiryStatus(enquiry._id, { status: nextStatus, message: message.trim() });
      setEnquiry(updated);
      setNextStatus(''); setMessage('');
      notify('Status updated.');
    } catch (err) {
      setError(err.message || 'Could not update the status.');
    } finally {
      setSubmittingStatus(false);
    }
  };

  const submitNote = async (e) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setSubmittingNote(true);
    try {
      const updated = await adminApi.addSupplierEnquiryNote(enquiry._id, noteText.trim());
      setEnquiry(updated);
      setNoteText('');
      notify('Note added.');
    } catch (err) {
      notify(err.message || 'Could not add this note.', { tone: 'error' });
    } finally {
      setSubmittingNote(false);
    }
  };

  const notifySupplier = async () => {
    setNotifying(true);
    try {
      const updated = await adminApi.notifySupplierForEnquiry(enquiry._id);
      setEnquiry(updated);
      notify('Supplier notified by email.');
    } catch (err) {
      notify(err.message || 'Could not notify the supplier — check it has a sourced email on file.', { tone: 'error' });
    } finally {
      setNotifying(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>{enquiry.enquiryNumber}</h1>
      <div style={{ marginBottom: '1rem' }}>
        <PdfDownloadButton admin kind="enquiry" id={enquiry._id} reference={enquiry.enquiryNumber} />
      </div>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <div className="admin-form-grid">
          <div><strong>Status</strong><div><SupplierEnquiryStatusBadge status={enquiry.status} /></div></div>
          <div><strong>Customer</strong><div>{enquiry.customerName}<br />{enquiry.customerEmail}{enquiry.customerPhone ? <><br />{enquiry.customerPhone}</> : null}</div></div>
          <div><strong>Preferred contact</strong><div>{enquiry.preferredContactMethod}</div></div>
          <div><strong>Dates</strong><div>{enquiry.startDate} – {enquiry.endDate}{enquiry.flexibleDates ? ' (flexible)' : ''}</div></div>
          <div><strong>Travelers</strong><div>{enquiry.travelerCount}</div></div>
          <div><strong>Submitted</strong><div>{new Date(enquiry.createdAt).toLocaleString()}</div></div>
        </div>
        <p><strong>What they need:</strong> {enquiry.serviceRequirements}</p>
      </div>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <h2>Supplier snapshot (at time of enquiry)</h2>
        <div className="admin-form-grid">
          <div><strong>Name</strong><div>{enquiry.supplierSnapshot.canonicalName}</div></div>
          <div><strong>Type</strong><div>{enquiry.supplierSnapshot.businessType}</div></div>
          <div><strong>Location</strong><div>{enquiry.supplierSnapshot.location?.destinationSlug || '—'}</div></div>
          {enquiry.supplierSnapshot.officialWebsite ? (
            <div><strong>Website</strong><div><a href={enquiry.supplierSnapshot.officialWebsite} target="_blank" rel="noreferrer">{enquiry.supplierSnapshot.officialWebsite}</a></div></div>
          ) : null}
        </div>
        <p className="admin-field-hint">This snapshot stays fixed even if the live supplier record is later edited, unpublished or deleted.</p>
      </div>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <h2>Notify the supplier</h2>
        <p className="admin-muted">
          Sends a plain, factual email to the supplier's own sourced contact address — forwarding what the
          traveller asked for and their contact details. This is never automatic; it never claims a booking or
          commitment on either side.
        </p>
        <button type="button" className="btn btn-ghost" onClick={notifySupplier} disabled={notifying}>
          {notifying ? 'Sending…' : 'Email the supplier'}
        </button>
        {enquiry.supplierNotifications?.length > 0 ? (
          <ul className="admin-activity-list mt-2">
            {enquiry.supplierNotifications.map((n, i) => (
              <li key={i}>
                <span className="admin-activity-summary">Sent to {n.sentTo}</span>
                <span className="admin-activity-meta">{new Date(n.sentAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <h2>Status history (customer-visible)</h2>
        <ul className="admin-activity-list">
          {enquiry.statusHistory.map((h, i) => (
            <li key={i}>
              <span className="admin-activity-summary">{SUPPLIER_ENQUIRY_STATUS_LABELS[h.toStatus] || h.toStatus}{h.message ? ` — ${h.message}` : ''}</span>
              <span className="admin-activity-meta">{h.actorRole} · {new Date(h.createdAt).toLocaleString()}</span>
            </li>
          ))}
        </ul>
      </div>

      {allowedNext.length > 0 ? (
        <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
          <h2>Change status</h2>
          {error ? <p className="admin-field-error">{error}</p> : null}
          <form onSubmit={submitStatus}>
            <Field label="New status" required>
              <SelectInput value={nextStatus} onChange={setNextStatus} options={[{ id: '', label: 'Choose a status…' }, ...allowedNext.map((s) => ({ id: s, label: SUPPLIER_ENQUIRY_STATUS_LABELS[s] }))]} />
            </Field>
            <Field label="Customer-visible message" required hint="Shown to the customer in their enquiry status history.">
              <textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} className="form-control" />
            </Field>
            <button type="submit" className="btn btn-primary mt-2" disabled={submittingStatus}>{submittingStatus ? 'Saving…' : 'Update status'}</button>
          </form>
        </div>
      ) : (
        <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
          <p className="admin-muted">This enquiry is in a terminal status — no further status changes are available.</p>
        </div>
      )}

      <div className="admin-card">
        <h2>Internal notes (never shown to the customer)</h2>
        <ul className="admin-activity-list">
          {enquiry.adminNotes?.map((n, i) => (
            <li key={i}>
              <span className="admin-activity-summary">{n.note}</span>
              <span className="admin-activity-meta">{new Date(n.createdAt).toLocaleString()}</span>
            </li>
          ))}
        </ul>
        <form onSubmit={submitNote} className="mt-2">
          <Field label="Add a note">
            <textarea rows={2} className="form-control" value={noteText} onChange={(e) => setNoteText(e.target.value)} />
          </Field>
          <button type="submit" className="btn btn-sm btn-ghost" disabled={submittingNote}>{submittingNote ? 'Saving…' : 'Add note'}</button>
        </form>
      </div>

      <div className="admin-form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin/supplier-enquiries')}>Back to enquiries</button>
      </div>
    </div>
  );
}
