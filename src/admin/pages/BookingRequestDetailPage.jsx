import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { PdfDownloadButton } from '../../components/PdfDownloadButton.jsx';
import { Field, TextInput, SelectInput, CheckboxInput } from '../components/FormFields.jsx';
import { BOOKING_STATUS_IDS, BOOKING_STATUS_LABELS, BookingStatusBadge } from './BookingRequestsPage.jsx';

// Mirrors server/src/modules/booking-requests/bookingRequest.model.js's
// BOOKING_STATUS_TRANSITIONS — this is UX only (which options the <select>
// offers); the server re-validates every transition independently and is
// the real enforcement.
const BOOKING_STATUS_TRANSITIONS = {
  pending: ['under_review', 'cancelled', 'declined'],
  under_review: ['operator_contacted', 'awaiting_customer', 'declined', 'cancelled'],
  operator_contacted: ['awaiting_customer', 'confirmed', 'declined', 'cancelled'],
  awaiting_customer: ['under_review', 'confirmed', 'declined', 'cancelled'],
  confirmed: ['cancelled'],
  declined: [],
  cancelled: [],
};
const CONFIRMATION_METHOD_OPTIONS = [
  { id: 'operator-phone', label: 'Operator phone confirmation' },
  { id: 'operator-email', label: 'Operator email confirmation' },
  { id: 'operator-portal', label: 'Official operator portal' },
  { id: 'other-verifiable', label: 'Other verifiable operator communication' },
];

export function BookingRequestDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useAdmin();

  const [state, setState] = useState('loading');
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');

  const [nextStatus, setNextStatus] = useState('');
  const [message, setMessage] = useState('');
  const [confirmation, setConfirmation] = useState({ method: 'operator-email', reference: '', confirmedAt: '', internalExplanation: '' });
  const [operatorCancellationConfirmed, setOperatorCancellationConfirmed] = useState(false);
  const [submittingStatus, setSubmittingStatus] = useState(false);

  const [noteText, setNoteText] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);

  const load = () => {
    setState('loading');
    adminApi.getAdminBookingRequest(id)
      .then((r) => { setRequest(r); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading inquiry…" />;
  if (state === 'error' || !request) return <AdminState icon={AlertCircle} title="Couldn't load this inquiry" />;

  const allowedNext = BOOKING_STATUS_TRANSITIONS[request.status] || [];

  const submitStatus = async (e) => {
    e.preventDefault();
    if (!nextStatus || !message.trim()) {
      setError('Choose a status and enter a customer-visible message.');
      return;
    }
    setError('');
    setSubmittingStatus(true);
    try {
      const body = { status: nextStatus, message: message.trim() };
      if (nextStatus === 'confirmed') {
        if (!confirmation.confirmedAt) { setError('Confirmation date/time is required to mark this confirmed.'); setSubmittingStatus(false); return; }
        body.confirmation = confirmation;
      }
      if (request.status === 'confirmed' && nextStatus === 'cancelled') {
        body.operatorCancellationConfirmed = operatorCancellationConfirmed;
      }
      const updated = await adminApi.updateBookingRequestStatus(request._id, body);
      setRequest(updated);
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
      const updated = await adminApi.addBookingRequestNote(request._id, noteText.trim());
      setRequest(updated);
      setNoteText('');
      notify('Note added.');
    } catch (err) {
      notify(err.message || 'Could not add this note.', { tone: 'error' });
    } finally {
      setSubmittingNote(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>{request.requestNumber}</h1>
      <div style={{ marginBottom: '1rem' }}>
        <PdfDownloadButton admin kind="inquiry" id={request._id} reference={request.requestNumber} />
      </div>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <div className="admin-form-grid">
          <div><strong>Status</strong><div><BookingStatusBadge status={request.status} /></div></div>
          <div><strong>Customer</strong><div>{request.customerName}<br />{request.customerEmail}{request.customerPhone ? <><br />{request.customerPhone}</> : null}</div></div>
          <div><strong>Preferred contact</strong><div>{request.preferredContactMethod}</div></div>
          <div><strong>Dates</strong><div>{request.startDate} – {request.endDate}{request.flexibleDates ? ' (flexible)' : ''}</div></div>
          <div><strong>Travelers</strong><div>{request.travelerCount}</div></div>
          <div><strong>Submitted</strong><div>{new Date(request.createdAt).toLocaleString()}</div></div>
        </div>
        {request.additionalRequirements ? <p><strong>Additional requirements:</strong> {request.additionalRequirements}</p> : null}
      </div>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <h2>Package snapshot (at time of inquiry)</h2>
        <div className="admin-form-grid">
          <div><strong>Title</strong><div>{request.packageSnapshot.title}</div></div>
          <div><strong>Operator</strong><div>{request.packageSnapshot.operatorName}</div></div>
          <div><strong>Source</strong><div><a href={request.packageSnapshot.operatorSourceUrl} target="_blank" rel="noreferrer">{request.packageSnapshot.operatorSourceUrl}</a></div></div>
          <div><strong>Indicative price</strong><div>{request.packageSnapshot.currency} {request.packageSnapshot.priceAmount} ({request.packageSnapshot.priceBasis})</div></div>
          <div><strong>Duration</strong><div>{request.packageSnapshot.durationLabel}</div></div>
          <div><strong>Price verified</strong><div>{new Date(request.packageSnapshot.priceVerifiedAt).toLocaleDateString()}</div></div>
        </div>
        <p className="admin-field-hint">This snapshot stays fixed even if the live package is later edited, unpublished or deleted.</p>
      </div>

      {request.confirmation ? (
        <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
          <h2>Operator confirmation on record</h2>
          <div className="admin-form-grid">
            <div><strong>Method</strong><div>{request.confirmation.method}</div></div>
            <div><strong>Reference</strong><div>{request.confirmation.reference || '—'}</div></div>
            <div><strong>Confirmed at</strong><div>{new Date(request.confirmation.confirmedAt).toLocaleString()}</div></div>
          </div>
          {request.confirmation.internalExplanation ? <p>{request.confirmation.internalExplanation}</p> : null}
        </div>
      ) : null}

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <h2>Status history (customer-visible)</h2>
        <ul className="admin-activity-list">
          {request.statusHistory.map((h, i) => (
            <li key={i}>
              <span className="admin-activity-summary">{BOOKING_STATUS_LABELS[h.toStatus] || h.toStatus}{h.message ? ` — ${h.message}` : ''}</span>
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
              <SelectInput value={nextStatus} onChange={setNextStatus} options={[{ id: '', label: 'Choose a status…' }, ...allowedNext.map((s) => ({ id: s, label: BOOKING_STATUS_LABELS[s] }))]} />
            </Field>
            <Field label="Customer-visible message" required hint="Shown to the customer in their inquiry status history.">
              <textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} className="form-control" />
            </Field>
            {nextStatus === 'confirmed' ? (
              <>
                <div className="admin-form-section">Genuine operator confirmation (required)</div>
                <Field label="Confirmation method" required>
                  <SelectInput value={confirmation.method} onChange={(v) => setConfirmation((c) => ({ ...c, method: v }))} options={CONFIRMATION_METHOD_OPTIONS} />
                </Field>
                <Field label="Reference">
                  <TextInput value={confirmation.reference} onChange={(v) => setConfirmation((c) => ({ ...c, reference: v }))} />
                </Field>
                <Field label="Confirmed at" required>
                  <input type="datetime-local" className="form-control" value={confirmation.confirmedAt} onChange={(e) => setConfirmation((c) => ({ ...c, confirmedAt: e.target.value }))} />
                </Field>
                <Field label="Internal explanation">
                  <textarea rows={2} className="form-control" value={confirmation.internalExplanation} onChange={(e) => setConfirmation((c) => ({ ...c, internalExplanation: e.target.value }))} />
                </Field>
              </>
            ) : null}
            {request.status === 'confirmed' && nextStatus === 'cancelled' ? (
              <CheckboxInput checked={operatorCancellationConfirmed} onChange={setOperatorCancellationConfirmed} label="I confirm the operator has genuinely cancelled this booking" />
            ) : null}
            <button type="submit" className="btn btn-primary mt-2" disabled={submittingStatus}>{submittingStatus ? 'Saving…' : 'Update status'}</button>
          </form>
        </div>
      ) : (
        <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
          <p className="admin-muted">This inquiry is in a terminal status — no further status changes are available.</p>
        </div>
      )}

      <div className="admin-card">
        <h2>Internal notes (never shown to the customer)</h2>
        <ul className="admin-activity-list">
          {request.adminNotes?.map((n, i) => (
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
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin/booking-requests')}>Back to inquiries</button>
      </div>
    </div>
  );
}
