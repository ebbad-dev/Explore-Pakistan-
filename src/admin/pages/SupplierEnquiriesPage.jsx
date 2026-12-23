import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Eye, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';

// Deliberately no 'confirmed' status here — see
// server/src/modules/supplier-enquiries/supplierEnquiry.model.js's own
// comment on why an enquiry to a supplier can never reach that state in
// this system.
export const SUPPLIER_ENQUIRY_STATUS_IDS = ['pending', 'acknowledged', 'supplier_contacted', 'closed', 'cancelled'];
export const SUPPLIER_ENQUIRY_STATUS_LABELS = {
  pending: 'Pending', acknowledged: 'Acknowledged', supplier_contacted: 'Supplier contacted',
  closed: 'Closed', cancelled: 'Cancelled',
};
const TERMINAL_STATUSES = new Set(['closed', 'cancelled']);

export function SupplierEnquiryStatusBadge({ status }) {
  const tone = TERMINAL_STATUSES.has(status) ? 'admin-badge-draft' : 'admin-badge-published';
  return <span className={`admin-badge ${tone}`}>{SUPPLIER_ENQUIRY_STATUS_LABELS[status] || status}</span>;
}

export function SupplierEnquiriesPage() {
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAdminSupplierEnquiries({ q: q || undefined, status: status || undefined, page, limit: 20 }, { signal: controller.signal })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, [q, status, page]);

  return (
    <div className="admin-page">
      <h1>Supplier enquiries</h1>

      <div className="admin-toolbar">
        <input className="form-control" placeholder="Search by reference, customer name or email…" value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} />
        <select className="form-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
          <option value="">All statuses</option>
          {SUPPLIER_ENQUIRY_STATUS_IDS.map((s) => <option key={s} value={s}>{SUPPLIER_ENQUIRY_STATUS_LABELS[s]}</option>)}
        </select>
        <Link to="/admin/reports" className="btn btn-ghost">Export CSV report</Link>
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading enquiries…" /> : null}
      {state === 'error' ? <AdminState icon={AlertCircle} title="Couldn't load enquiries">Check your connection and try again.</AdminState> : null}

      {state === 'ready' ? (
        <>
          <DataTable
            rows={items}
            emptyMessage="No supplier enquiries match these filters."
            columns={[
              { key: 'enquiryNumber', header: 'Reference', render: (r) => <strong>{r.enquiryNumber}</strong> },
              { key: 'supplier', header: 'Supplier', render: (r) => r.supplierSnapshot.canonicalName },
              { key: 'customer', header: 'Customer', render: (r) => <>{r.customerName}<br /><span className="admin-muted">{r.customerEmail}</span></> },
              { key: 'dates', header: 'Dates', render: (r) => `${r.startDate} – ${r.endDate}` },
              { key: 'status', header: 'Status', render: (r) => <SupplierEnquiryStatusBadge status={r.status} /> },
              { key: 'createdAt', header: 'Submitted', render: (r) => new Date(r.createdAt).toLocaleDateString() },
              {
                key: 'actions', header: '', render: (r) => (
                  <Link to={`/admin/supplier-enquiries/${r._id}`} className="btn btn-sm btn-ghost" aria-label={`View ${r.enquiryNumber}`}>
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
