import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { REGIONS } from '../../data/taxonomy.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

export function DestinationsPage() {
  const { notify } = useAdmin();
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('');
  const [isPublished, setIsPublished] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const load = () => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAdminDestinations({ q: q || undefined, region: region || undefined, isPublished: isPublished || undefined, page, limit: 20 }, { signal: controller.signal })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  };

  useEffect(() => load(), [q, region, isPublished, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const togglePublished = async (destination) => {
    try {
      const updated = await adminApi.updateDestination(destination._id, { isPublished: !destination.isPublished });
      setItems((list) => list.map((d) => (d._id === destination._id ? updated : d)));
      notify(updated.isPublished ? 'Destination published.' : 'Destination unpublished.');
    } catch (err) {
      notify(err.message || 'Could not update publication status.', { tone: 'error' });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await adminApi.deleteDestination(deleteTarget._id);
      notify('Destination deleted.');
      setDeleteTarget(null);
      load();
    } catch (err) {
      setDeleteError(err.message || 'Could not delete this destination.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>Destinations</h1>

      <div className="admin-toolbar">
        <input className="form-control" placeholder="Search by name…" value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} />
        <select className="form-select" value={region} onChange={(e) => { setPage(1); setRegion(e.target.value); }}>
          <option value="">All regions</option>
          {REGIONS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select className="form-select" value={isPublished} onChange={(e) => { setPage(1); setIsPublished(e.target.value); }}>
          <option value="">All statuses</option>
          <option value="true">Published</option>
          <option value="false">Unpublished</option>
        </select>
        <div className="admin-toolbar-spacer" />
        <Link to="/admin/destinations/new" className="btn btn-primary">
          <Plus size={16} aria-hidden="true" /> New destination
        </Link>
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading destinations…" /> : null}
      {state === 'error' ? <AdminState icon={AlertCircle} title="Couldn't load destinations">Check your connection and try again.</AdminState> : null}

      {state === 'ready' ? (
        <>
          <DataTable
            rows={items}
            emptyMessage="No destinations match these filters."
            columns={[
              { key: 'name', header: 'Name', render: (d) => <strong>{d.name}</strong> },
              { key: 'region', header: 'Region', render: (d) => REGIONS.find((r) => r.id === d.region)?.name || d.region },
              { key: 'status', header: 'Status', render: (d) => <StatusBadge published={d.isPublished} /> },
              { key: 'featured', header: 'Featured', render: (d) => (d.featured ? 'Yes' : '—') },
              {
                key: 'actions',
                header: '',
                render: (d) => (
                  <div className="admin-row-actions">
                    <Link to={`/admin/destinations/${d._id}`} className="btn btn-sm btn-ghost" aria-label={`Edit ${d.name}`}>
                      <Pencil size={14} aria-hidden="true" />
                    </Link>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => togglePublished(d)}>
                      {d.isPublished ? 'Unpublish' : 'Publish'}
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setDeleteTarget(d); setDeleteError(''); }} aria-label={`Delete ${d.name}`}>
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ),
              },
            ]}
          />
          <Pagination page={pagination.page} totalPages={pagination.totalPages} onChange={setPage} />
        </>
      ) : null}

      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete "${deleteTarget?.name}"?`}
        body={deleteError || 'This permanently removes the destination. If it is referenced by any trip or favourite, deletion will be refused — unpublish it instead.'}
        confirmLabel="Delete"
        danger
        busy={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
