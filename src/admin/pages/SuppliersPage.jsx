import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Loader2, Plus } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { Badge } from '../components/StatusBadge.jsx';
import { BUSINESS_TYPE_LABEL, GOVERNMENT_REGISTRATION_STATUS, PARTNERSHIP_STATUS, toOptions } from './supplierEnums.js';

export function SuppliersPage() {
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [q, setQ] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [governmentRegistrationStatus, setGovernmentRegistrationStatus] = useState('');
  const [partnershipStatus, setPartnershipStatus] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAdminSuppliers(
      {
        q: q || undefined,
        businessType: businessType || undefined,
        governmentRegistrationStatus: governmentRegistrationStatus || undefined,
        partnershipStatus: partnershipStatus || undefined,
        page, limit: 20,
      },
      { signal: controller.signal },
    )
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, businessType, governmentRegistrationStatus, partnershipStatus, page]);

  return (
    <div className="admin-page">
      <h1>Suppliers</h1>
      <p className="admin-muted">
        Research leads and candidate suppliers. A record here is never a published listing, a verified licence, or an
        agreement with Explore Pakistan on its own — see each supplier&rsquo;s detail page for its independent statuses.
      </p>

      <div className="admin-toolbar">
        <input
          className="form-control"
          placeholder="Search by name…"
          aria-label="Search suppliers by name"
          value={q}
          onChange={(e) => { setPage(1); setQ(e.target.value); }}
        />
        <select
          className="form-select"
          aria-label="Filter suppliers by business type"
          value={businessType}
          onChange={(e) => { setPage(1); setBusinessType(e.target.value); }}
        >
          <option value="">All business types</option>
          {toOptions(BUSINESS_TYPE_LABEL).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <select
          className="form-select"
          aria-label="Filter suppliers by government registration status"
          value={governmentRegistrationStatus}
          onChange={(e) => { setPage(1); setGovernmentRegistrationStatus(e.target.value); }}
        >
          <option value="">All government registration statuses</option>
          {toOptions(GOVERNMENT_REGISTRATION_STATUS).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <select
          className="form-select"
          aria-label="Filter suppliers by partnership status"
          value={partnershipStatus}
          onChange={(e) => { setPage(1); setPartnershipStatus(e.target.value); }}
        >
          <option value="">All partnership statuses</option>
          {toOptions(PARTNERSHIP_STATUS).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <div className="admin-toolbar-spacer" />
        <Link to="/admin/suppliers/new" className="btn btn-primary">
          <Plus size={16} aria-hidden="true" /> New supplier
        </Link>
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading suppliers…" /> : null}
      {state === 'error' ? <AdminState icon={AlertCircle} title="Couldn't load suppliers">Check your connection and try again.</AdminState> : null}

      {state === 'ready' ? (
        <>
          <DataTable
            rows={items}
            emptyMessage="No suppliers match these filters."
            columns={[
              { key: 'canonicalName', header: 'Name', render: (s) => <strong>{s.canonicalName}</strong> },
              { key: 'businessType', header: 'Type', render: (s) => BUSINESS_TYPE_LABEL[s.businessType] || s.businessType },
              {
                key: 'governmentRegistrationStatus',
                header: 'Government registration',
                render: (s) => {
                  const entry = GOVERNMENT_REGISTRATION_STATUS[s.governmentRegistrationStatus];
                  return <Badge tone={entry?.tone}>{entry?.label || s.governmentRegistrationStatus}</Badge>;
                },
              },
              {
                key: 'partnershipStatus',
                header: 'Partnership',
                render: (s) => {
                  const entry = PARTNERSHIP_STATUS[s.partnershipStatus];
                  return <Badge tone={entry?.tone}>{entry?.label || s.partnershipStatus}</Badge>;
                },
              },
              {
                key: 'isPublished',
                header: 'Published',
                render: (s) => <Badge tone={s.isPublished ? 'success' : 'neutral'}>{s.isPublished ? 'Yes' : 'No'}</Badge>,
              },
              {
                key: 'actions',
                header: '',
                render: (s) => (
                  <Link to={`/admin/suppliers/${s._id}`} className="btn btn-sm btn-ghost">Open</Link>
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
