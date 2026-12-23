import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Eye, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';

export const BOOKING_STATUS_IDS = [
  'pending', 'under_review', 'operator_contacted', 'awaiting_customer', 'confirmed', 'declined', 'cancelled',
];
export const BOOKING_STATUS_LABELS = {
  pending: 'Pending', under_review: 'Under review', operator_contacted: 'Operator contacted',
  awaiting_customer: 'Awaiting customer', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled',
};
const TERMINAL_STATUSES = new Set(['confirmed', 'declined', 'cancelled']);

export function BookingStatusBadge({ status }) {
  const tone = status === 'confirmed' ? 'admin-badge-published' : TERMINAL_STATUSES.has(status) ? 'admin-badge-draft' : 'admin-badge-published';
  return <span className={`admin-badge ${tone}`}>{BOOKING_STATUS_LABELS[status] || status}</span>;
}

export function BookingRequestsPage() {
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAdminBookingRequests({ q: q || undefined, status: status || undefined, page, limit: 20 }, { signal: controller.signal })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, [q, status, page]);

  return (
    <div className="admin-page">
      <h1>Booking inquiries</h1>

      <div className="admin-toolbar">
        <input className="form-control" placeholder="Search by reference, customer name or email…" value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} />
        <select className="form-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
          <option value="">All statuses</option>
          {BOOKING_STATUS_IDS.map((s) => <option key={s} value={s}>{BOOKING_STATUS_LABELS[s]}</option>)}
        </select>
        <Link to="/admin/reports" className="btn btn-ghost">Export CSV report</Link>
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading inquiries…" /> : null}
      {state === 'error' ? <AdminState icon={AlertCircle} title="Couldn't load inquiries">Check your connection and try again.</AdminState> : null}

      {state === 'ready' ? (
        <>
          <DataTable
            rows={items}
            emptyMessage="No booking inquiries match these filters."
            columns={[
              { key: 'requestNumber', header: 'Reference', render: (r) => <strong>{r.requestNumber}</strong> },
              { key: 'package', header: 'Package', render: (r) => r.packageSnapshot.title },
              { key: 'customer', header: 'Customer', render: (r) => <>{r.customerName}<br /><span className="admin-muted">{r.customerEmail}</span></> },
              { key: 'dates', header: 'Dates', render: (r) => `${r.startDate} – ${r.endDate}` },
              { key: 'status', header: 'Status', render: (r) => <BookingStatusBadge status={r.status} /> },
              { key: 'createdAt', header: 'Submitted', render: (r) => new Date(r.createdAt).toLocaleDateString() },
              {
                key: 'actions', header: '', render: (r) => (
                  <Link to={`/admin/booking-requests/${r._id}`} className="btn btn-sm btn-ghost" aria-label={`View ${r.requestNumber}`}>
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
