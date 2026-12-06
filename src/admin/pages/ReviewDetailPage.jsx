import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { ReviewStatusBadge } from './ReviewsPage.jsx';

// Mirrors server/src/modules/reviews/review.controller.js's
// REVIEW_MODERATION_TRANSITIONS exactly — UX only, deciding which action
// buttons to show. The server independently re-validates every
// transition and is the real enforcement.
const REVIEW_MODERATION_TRANSITIONS = {
  pending: ['published', 'rejected'],
  published: ['rejected'],
  rejected: ['published'],
};

export function ReviewDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useAdmin();

  const [state, setState] = useState('loading');
  const [review, setReview] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [publishing, setPublishing] = useState(false);

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  // GET /admin/reviews/:id returns {id, author:{...}, destination:{...}, ...}
  // (review.controller.js's toAdminReviewView). The PATCH .../status
  // response is deliberately *not* reused to update this view — it
  // returns a different shape, review.toObject() (raw userId/
  // destinationId, _id instead of id, no author/destination names) —
  // so every successful mutation re-fetches this detail view instead of
  // trusting its response body to match.
  const load = useCallback(() => {
    setState('loading');
    adminApi.getAdminReview(id)
      .then((r) => { setReview(r); setState('ready'); })
      .catch(() => setState('error'));
  }, [id]);
  useEffect(() => { load(); }, [load, reloadToken]);

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading review…" />;
  if (state === 'error' || !review) {
    return (
      <AdminState icon={AlertCircle} title="Couldn't load this review" actions={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setReloadToken((t) => t + 1)}>Try again</button>} />
    );
  }

  const allowedNext = REVIEW_MODERATION_TRANSITIONS[review.status] || [];
  const actionBusy = publishing || rejecting || deleting;

  const publish = async () => {
    setPublishing(true);
    try {
      await adminApi.publishReview(review.id);
      notify('Review published.');
      load();
    } catch (err) {
      notify(err.message || 'Could not publish this review.', { tone: 'error' });
    } finally {
      setPublishing(false);
    }
  };

  const openReject = () => { setRejectReason(''); setRejectError(''); setRejectOpen(true); };

  const submitReject = async () => {
    const trimmed = rejectReason.trim();
    if (!trimmed) { setRejectError('A rejection reason is required.'); return; }
    if (trimmed.length > 500) { setRejectError('Keep the reason to 500 characters or fewer.'); return; }
    setRejectError('');
    setRejecting(true);
    try {
      await adminApi.rejectReview(review.id, trimmed);
      notify('Review rejected.');
      setRejectOpen(false);
      load();
    } catch (err) {
      // The entered reason stays in the dialog on failure — never cleared.
      setRejectError(err.message || 'Could not reject this review.');
    } finally {
      setRejecting(false);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await adminApi.deleteAdminReview(review.id);
      notify('Review deleted.');
      navigate('/admin/reviews');
    } catch (err) {
      setDeleteError(err.message || 'Could not delete this review.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>Review by {review.author?.name || 'an unknown author'}</h1>

      <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <div className="admin-form-grid">
          <div><strong>Status</strong><div><ReviewStatusBadge status={review.status} /></div></div>
          <div><strong>Rating</strong><div>{review.rating} / 5</div></div>
          <div><strong>Author</strong><div>{review.author?.name || '—'}</div></div>
          <div>
            <strong>Destination</strong>
            <div>{review.destination ? <Link to={`/destinations/${review.destination.slug}`} target="_blank" rel="noreferrer">{review.destination.name}</Link> : '—'}</div>
          </div>
          <div><strong>Submitted</strong><div>{new Date(review.createdAt).toLocaleString()}</div></div>
          <div><strong>Last updated</strong><div>{new Date(review.updatedAt).toLocaleString()}</div></div>
        </div>
        {review.title ? <p><strong>Title:</strong> {review.title}</p> : null}
        {review.body ? <p>{review.body}</p> : <p className="admin-muted">No review text was submitted — rating only.</p>}
      </div>

      {review.moderation ? (
        <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
          <h2>Moderation on record</h2>
          <div className="admin-form-grid">
            <div><strong>Moderated by (admin id)</strong><div>{review.moderation.moderatedByAdminId}</div></div>
            <div><strong>Moderated at</strong><div>{new Date(review.moderation.moderatedAt).toLocaleString()}</div></div>
          </div>
          {review.moderation.reason ? (
            <p><strong>Rejection reason (visible to the author via their account, never publicly):</strong> {review.moderation.reason}</p>
          ) : null}
        </div>
      ) : null}

      {allowedNext.length > 0 ? (
        <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
          <h2>Moderate this review</h2>
          <div className="admin-form-actions">
            {allowedNext.includes('published') ? (
              <button type="button" className="btn btn-primary" onClick={publish} disabled={actionBusy}>
                {publishing ? 'Publishing…' : 'Approve / publish'}
              </button>
            ) : null}
            {allowedNext.includes('rejected') ? (
              <button type="button" className="btn btn-danger-soft" onClick={openReject} disabled={actionBusy}>Reject…</button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="admin-card" style={{ marginBottom: '1.5rem' }}>
          <p className="admin-muted">This review is in its only reachable state from here — no further status change is offered.</p>
        </div>
      )}

      <div className="admin-form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin/reviews')} disabled={actionBusy}>Back to reviews</button>
        <button type="button" className="btn btn-ghost text-danger-soft" onClick={() => { setDeleteError(''); setDeleteOpen(true); }} disabled={actionBusy}>
          Delete permanently
        </button>
      </div>

      <ConfirmDialog
        open={rejectOpen}
        title="Reject review"
        body={(
          <>
            <p>This reason is shown to the review&rsquo;s author in their account. It is never shown publicly.</p>
            <textarea
              className="form-control"
              rows={3}
              maxLength={500}
              value={rejectReason}
              onChange={(e) => { setRejectReason(e.target.value); setRejectError(''); }}
              aria-label="Rejection reason"
              disabled={rejecting}
            />
            <div className="admin-field-hint">{rejectReason.length}/500</div>
            {rejectError ? <div className="admin-field-error">{rejectError}</div> : null}
          </>
        )}
        confirmLabel={rejecting ? 'Rejecting…' : 'Reject review'}
        danger
        busy={rejecting}
        onConfirm={submitReject}
        onCancel={() => setRejectOpen(false)}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this review permanently?"
        body={deleteError || 'This permanently removes the review. This cannot be undone.'}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
