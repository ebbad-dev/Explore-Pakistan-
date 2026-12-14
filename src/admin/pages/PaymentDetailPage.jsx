import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { Field, TextInput } from '../components/FormFields.jsx';

const STATUS_LABELS = { pending: 'Pending', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled', refunded: 'Refunded' };
const PROVIDER_LABELS = { payfast: 'PayFast', safepay: 'Safepay', mock: 'Mock (dev/test only)' };

function formatPkr(amount) {
  return `PKR ${Number(amount || 0).toLocaleString('en-PK')}`;
}

export function PaymentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useAdmin();

  const [state, setState] = useState('loading');
  const [payment, setPayment] = useState(null);

  const [refundAmount, setRefundAmount] = useState('');
  const [refundNote, setRefundNote] = useState('');
  const [refundError, setRefundError] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);

  const load = () => {
    setState('loading');
    adminApi.getAdminPayment(id)
      .then((p) => { setPayment(p); setRefundAmount(String(p.amount)); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading payment…" />;
  if (state === 'error' || !payment) return <AdminState icon={AlertCircle} title="Couldn't load this payment" />;

  const submitRefund = async (e) => {
    e.preventDefault();
    if (!refundNote.trim()) { setRefundError('Explain where/how this refund was actually issued (required).'); return; }
    setRefundError('');
    setSubmittingRefund(true);
    try {
      const updated = await adminApi.recordPaymentRefund(payment._id, { amount: Number(refundAmount), note: refundNote.trim() });
      setPayment(updated);
      notify('Refund recorded. This did not itself issue a refund — only record that one already happened.');
    } catch (err) {
      setRefundError(err.message || 'Could not record this refund.');
    } finally {
      setSubmittingRefund(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>{payment.orderRef}</h1>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <div className="admin-form-grid">
          <div><strong>Account</strong><div>{payment.userId?.name}<br />{payment.userId?.email}</div></div>
          <div><strong>Plan</strong><div>{payment.planId}</div></div>
          <div><strong>Provider</strong><div>{PROVIDER_LABELS[payment.provider] || payment.provider}</div></div>
          <div><strong>Status</strong><div>{STATUS_LABELS[payment.status] || payment.status}</div></div>
          <div><strong>Amount</strong><div>{formatPkr(payment.amount)} {payment.currency}</div></div>
          <div><strong>Created</strong><div>{new Date(payment.createdAt).toLocaleString()}</div></div>
          {payment.providerOrderId ? <div><strong>Provider order id</strong><div>{payment.providerOrderId}</div></div> : null}
          {payment.providerTransactionId ? <div><strong>Provider transaction id</strong><div>{payment.providerTransactionId}</div></div> : null}
          {payment.failureReason ? <div><strong>Failure reason</strong><div>{payment.failureReason}</div></div> : null}
          {payment.status === 'refunded' ? (
            <>
              <div><strong>Refunded amount</strong><div>{formatPkr(payment.refundedAmount)}</div></div>
              <div><strong>Refunded at</strong><div>{new Date(payment.refundedAt).toLocaleString()}</div></div>
              <div><strong>Refund note</strong><div>{payment.refundNote}</div></div>
            </>
          ) : null}
        </div>
      </div>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <h2>Event history</h2>
        {payment.events?.length ? (
          <ul className="admin-activity-list">
            {payment.events.map((ev, i) => (
              <li key={i}>
                <span className="admin-activity-summary">{ev.source}</span>
                <span className="admin-activity-meta">{new Date(ev.receivedAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        ) : <p className="admin-muted">No webhook or verification events recorded yet.</p>}
      </div>

      {payment.status === 'completed' ? (
        <div className="admin-card">
          <h2>Record a refund</h2>
          <p className="admin-muted small">
            This never contacts {PROVIDER_LABELS[payment.provider] || payment.provider} or moves money — no provider
            refund API is integrated yet. Use this only after the refund has actually been issued through the
            provider's own dashboard or support channel, so our records match reality. Recording it immediately ends
            the member's current membership (reverts to Explorer) — there is no proration.
          </p>
          {refundError ? <p className="admin-field-error">{refundError}</p> : null}
          <form onSubmit={submitRefund}>
            <Field label="Refund amount (PKR)" required>
              <TextInput value={refundAmount} onChange={setRefundAmount} type="number" min="0" />
            </Field>
            <Field label="How/where this refund was actually issued" required hint="e.g. 'Refunded via PayFast merchant dashboard, ref #1234 on 2026-12-10.'">
              <textarea rows={2} className="form-control" value={refundNote} onChange={(e) => setRefundNote(e.target.value)} />
            </Field>
            <button type="submit" className="btn btn-primary mt-2" disabled={submittingRefund}>{submittingRefund ? 'Saving…' : 'Record refund'}</button>
          </form>
        </div>
      ) : null}

      <div className="admin-form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin/payments')}>Back to payments</button>
      </div>
    </div>
  );
}
