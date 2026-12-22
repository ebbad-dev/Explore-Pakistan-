import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, Eye, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';

// `all` is a real value the backend's listAdminReviewsQuerySchema accepts
// (server/src/modules/reviews/review.validation.js) — not a client-side
// convention of "send nothing".
export const REVIEW_STATUS_FILTERS = ['pending', 'published', 'rejected', 'all'];
export const REVIEW_STATUS_LABELS = { pending: 'Pending', published: 'Published', rejected: 'Rejected', all: 'All statuses' };

export function ReviewStatusBadge({ status }) {
  const tones = { pending: 'admin-badge-warning', published: 'admin-badge-published', rejected: 'admin-badge-danger' };
  const tone = tones[status] || 'admin-badge-draft';
  return <span className={`admin-badge ${tone}`}>{REVIEW_STATUS_LABELS[status] || status}</span>;
}

function previewText(review) {
  if (review.title) return review.title;
  if (!review.body) return '—';
  return review.body.length > 60 ? `${review.body.slice(0, 60)}…` : review.body;
}

// The moderation queue's whole purpose is surfacing what needs action, so
// it opens on `pending` — the backend's own default if the param were
// omitted (server/src/modules/reviews/review.validation.js), sent
// explicitly here so the UI's selected filter always matches what was
// actually requested.
export function ReviewsPage() {
  // Reads ?status= once, on mount — lets the dashboard's "Pending reviews"
  // stat card link straight into /admin/reviews?status=pending with the
  // filter pre-selected (Phase 9G), instead of opening on `pending` always
  // and forcing a second click to confirm that's the one already
  // requested. An unrecognised or absent value still falls back to the
  // queue's own default.
  const [searchParams] = useSearchParams();
  const initialStatus = REVIEW_STATUS_FILTERS.includes(searchParams.get('status')) ? searchParams.get('status') : 'pending';

  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [status, setStatus] = useState(initialStatus);
  const [destinationSlug, setDestinationSlug] = useState('');
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAdminReviews({ status, destinationSlug: destinationSlug.trim() || undefined, page, limit: 20 }, { signal: controller.signal })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, [status, destinationSlug, page, reloadToken]);

  return (
    <div className="admin-page">
      <h1>Reviews</h1>

      <div className="admin-toolbar">
        <select className="form-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} aria-label="Filter reviews by status">
          {REVIEW_STATUS_FILTERS.map((s) => <option key={s} value={s}>{REVIEW_STATUS_LABELS[s]}</option>)}
        </select>
        <input
          className="form-control"
          placeholder="Filter by exact destination slug…"
          value={destinationSlug}
          onChange={(e) => { setPage(1); setDestinationSlug(e.target.value); }}
          aria-label="Filter reviews by destination slug"
        />
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading reviews…" /> : null}
      {state === 'error' ? (
        <AdminState
          icon={AlertCircle}
          title="Couldn't load reviews"
          actions={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setReloadToken((t) => t + 1)}>Try again</button>}
        >
          Check your connection and try again.
        </AdminState>
      ) : null}

      {state === 'ready' ? (
        <>
          <DataTable
            rows={items}
            keyField="id"
            label="Reviews table"
            emptyMessage={status === 'pending' ? 'No reviews are awaiting approval.' : 'No reviews match these filters.'}
            columns={[
              { key: 'author', header: 'Author', render: (r) => r.author?.name || '—' },
              { key: 'destination', header: 'Destination', render: (r) => r.destination?.name || '—' },
              { key: 'rating', header: 'Rating', render: (r) => `${r.rating} / 5` },
              { key: 'content', header: 'Review', render: (r) => previewText(r) },
              { key: 'status', header: 'Status', render: (r) => <ReviewStatusBadge status={r.status} /> },
              { key: 'createdAt', header: 'Submitted', render: (r) => new Date(r.createdAt).toLocaleDateString() },
              {
                key: 'actions', header: '', render: (r) => (
                  <Link to={`/admin/reviews/${r.id}`} className="btn btn-sm btn-ghost" aria-label={`View review by ${r.author?.name || 'this author'}`}>
                    <Eye size={14} aria-hidden="true" />
                  </Link>
                ),
              },
            ]}
          />
          <Pagination page={pagination.page} totalPages={pagination.totalPages} onChange={setPage} />
        </>
      ) : null}
    </div>
  );
}
