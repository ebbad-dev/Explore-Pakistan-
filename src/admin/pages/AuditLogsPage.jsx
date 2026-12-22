import { useEffect, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';

const RESOURCE_TYPES = ['Destination', 'Package', 'Story', 'User', 'Image'];

export function AuditLogsPage() {
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [resourceType, setResourceType] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAuditLogs({ resourceType: resourceType || undefined, action: action || undefined, page, limit: 25 }, { signal: controller.signal })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, [resourceType, action, page, reloadToken]);

  return (
    <div className="admin-page">
      <h1>Audit logs</h1>

      <div className="admin-toolbar">
        <select className="form-select" aria-label="Filter audit logs by resource type" value={resourceType} onChange={(e) => { setPage(1); setResourceType(e.target.value); }}>
          <option value="">All resource types</option>
          {RESOURCE_TYPES.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <input
          className="form-control"
          aria-label="Filter audit logs by action"
          placeholder="Filter by action (e.g. destination.publish)…"
          value={action}
          onChange={(e) => { setPage(1); setAction(e.target.value); }}
        />
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading audit logs…" /> : null}
      {state === 'error' ? (
        <AdminState
          icon={AlertCircle}
          title="Couldn't load audit logs"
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
            label="Audit log table"
            emptyMessage="No administrative activity matches these filters."
            columns={[
              { key: 'summary', header: 'Action', render: (l) => <strong>{l.summary}</strong> },
              { key: 'resourceType', header: 'Resource' },
              { key: 'action', header: 'Event', render: (l) => <code>{l.action}</code> },
              { key: 'actor', header: 'By', render: (l) => (l.actor ? l.actor.name : 'Unknown') },
              { key: 'createdAt', header: 'When', render: (l) => new Date(l.createdAt).toLocaleString() },
            ]}
          />
          <Pagination page={pagination.page} totalPages={pagination.totalPages} onChange={setPage} />
        </>
      ) : null}
    </div>
  );
}
