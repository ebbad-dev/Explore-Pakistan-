import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';

const STATUS_LABELS = { pending: 'Pending', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled', refunded: 'Refunded' };
const PROVIDER_LABELS = { payfast: 'PayFast', safepay: 'Safepay', mock: 'Mock (dev/test only)' };

function formatPkr(amount) {
  return `PKR ${Number(amount || 0).toLocaleString('en-PK')}`;
}

export function PaymentsPage() {
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [status, setStatus] = useState('');
  const [provider, setProvider] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAdminPayments({ status: status || undefined, provider: provider || undefined, q: q || undefined, page, limit: 20 }, { signal: controller.signal })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, [status, provider, q, page]);

  return (
    <div className="admin-page">
      <h1>Payments</h1>
      <p className="admin-muted">
        Every real or mock payment attempt for a membership, in order. A payment reaching "completed" is what actually
        activates a membership — see <code>membership.controller.js</code>'s <code>finalizePaymentCompleted</code>.
        No refund is issued from here; recording a refund only marks it so after it was actually issued through the
        provider's own dashboard or support channel.
      </p>

      <div className="admin-toolbar">
        <input className="form-control" placeholder="Search by order reference…" value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} style={{ maxWidth: 260 }} />
        <select className="form-select" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <select className="form-select" value={provider} onChange={(e) => { setPage(1); setProvider(e.target.value); }}>
          <option value="">All providers</option>
          {Object.entries(PROVIDER_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading payments…" /> : null}
      {state === 'error' ? <AdminState icon={AlertCircle} title="Couldn't load payments">Check your connection and try again.</AdminState> : null}

      {state === 'ready' ? (
        <>
          <DataTable
            rows={items}
            emptyMessage="No payments match these filters."
            columns={[
              { key: 'orderRef', header: 'Order ref', render: (p) => <Link to={`/admin/payments/${p._id}`}>{p.orderRef}</Link> },
              { key: 'account', header: 'Account', render: (p) => <>{p.userId?.name}<br /><span className="admin-muted">{p.userId?.email}</span></> },
              { key: 'provider', header: 'Provider', render: (p) => PROVIDER_LABELS[p.provider] || p.provider },
              { key: 'amount', header: 'Amount', render: (p) => `${formatPkr(p.amount)}${p.status === 'refunded' ? ` (refunded ${formatPkr(p.refundedAmount)})` : ''}` },
              { key: 'status', header: 'Status', render: (p) => STATUS_LABELS[p.status] || p.status },
              { key: 'createdAt', header: 'Created', render: (p) => new Date(p.createdAt).toLocaleString() },
            ]}
          />
          <Pagination page={pagination.page} totalPages={pagination.totalPages} onChange={setPage} />
        </>
      ) : null}
    </div>
  );
}
