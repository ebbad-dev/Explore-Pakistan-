import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';

const PLAN_LABELS = { plus: 'Explorer Plus', trailblazer: 'Trailblazer' };
const STATUS_LABELS = { active: 'Active', expired: 'Expired', cancelled: 'Cancelled' };

export function MembershipsPage() {
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [status, setStatus] = useState('');
  const [planId, setPlanId] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAdminMemberships({ status: status || undefined, planId: planId || undefined, page, limit: 20 }, { signal: controller.signal })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, [status, planId, page]);

  return (
    <div className="admin-page">
      <h1>Memberships</h1>
      <p className="admin-muted">
        Real, account-bound entitlements — activated only after a payment is verified (see <Link to="/admin/payments">Payments</Link>).
        There is no client-side way for an account to set its own plan.
      </p>

      <div className="admin-toolbar">
        <select className="form-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <select className="form-select" value={planId} onChange={(e) => { setPage(1); setPlanId(e.target.value); }}>
          <option value="">All plans</option>
          {Object.entries(PLAN_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading memberships…" /> : null}
      {state === 'error' ? <AdminState icon={AlertCircle} title="Couldn't load memberships">Check your connection and try again.</AdminState> : null}

      {state === 'ready' ? (
        <>
          <DataTable
            rows={items}
            emptyMessage="No memberships match these filters."
            columns={[
              { key: 'account', header: 'Account', render: (m) => <>{m.userId?.name}<br /><span className="admin-muted">{m.userId?.email}</span></> },
              { key: 'plan', header: 'Plan', render: (m) => PLAN_LABELS[m.planId] || m.planId },
              { key: 'status', header: 'Status', render: (m) => STATUS_LABELS[m.status] || m.status },
              { key: 'startedAt', header: 'Started', render: (m) => new Date(m.startedAt).toLocaleDateString() },
              { key: 'expiresAt', header: 'Expires', render: (m) => new Date(m.expiresAt).toLocaleDateString() },
              {
                key: 'payment', header: '', render: (m) => (
                  m.lastPaymentId ? <Link to={`/admin/payments/${m.lastPaymentId}`} className="btn btn-sm btn-ghost">View payment</Link> : null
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
