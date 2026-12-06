import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { formatPkr } from '../../utils/format.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

export function PackagesPage() {
  const { notify } = useAdmin();
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [q, setQ] = useState('');
  const [isPublished, setIsPublished] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const load = () => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAdminPackages({ q: q || undefined, isPublished: isPublished || undefined, page, limit: 20 }, { signal: controller.signal })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  };

  useEffect(() => load(), [q, isPublished, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const togglePublished = async (pkg) => {
    try {
      const updated = await adminApi.updatePackage(pkg._id, { isPublished: !pkg.isPublished });
      setItems((list) => list.map((p) => (p._id === pkg._id ? updated : p)));
      notify(updated.isPublished ? 'Package published.' : 'Package unpublished.');
    } catch (err) {
      notify(err.message || 'Could not update publication status.', { tone: 'error' });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await adminApi.deletePackage(deleteTarget._id);
      notify('Package deleted.');
      setDeleteTarget(null);
      load();
    } catch (err) {
      setDeleteError(err.message || 'Could not delete this package.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>Tour packages</h1>

      <div className="admin-toolbar">
        <input className="form-control" placeholder="Search by title…" value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} />
        <select className="form-select" value={isPublished} onChange={(e) => { setPage(1); setIsPublished(e.target.value); }}>
          <option value="">All statuses</option>
          <option value="true">Published</option>
          <option value="false">Unpublished</option>
        </select>
        <div className="admin-toolbar-spacer" />
        <Link to="/admin/packages/new" className="btn btn-primary">
          <Plus size={16} aria-hidden="true" /> New package
        </Link>
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading packages…" /> : null}
      {state === 'error' ? <AdminState icon={AlertCircle} title="Couldn't load packages">Check your connection and try again.</AdminState> : null}

      {state === 'ready' ? (
        <>
          <DataTable
            rows={items}
            emptyMessage="No packages match these filters."
            columns={[
              { key: 'title', header: 'Title', render: (p) => <strong>{p.title}</strong> },
              { key: 'operator', header: 'Operator', render: (p) => p.operator?.name },
              { key: 'price', header: 'Price', render: (p) => formatPkr(p.priceAmount) },
              { key: 'status', header: 'Status', render: (p) => <StatusBadge published={p.isPublished} /> },
              {
                key: 'actions',
                header: '',
                render: (p) => (
                  <div className="admin-row-actions">
                    <Link to={`/admin/packages/${p._id}`} className="btn btn-sm btn-ghost" aria-label={`Edit ${p.title}`}>
                      <Pencil size={14} aria-hidden="true" />
                    </Link>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => togglePublished(p)}>
                      {p.isPublished ? 'Unpublish' : 'Publish'}
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setDeleteTarget(p); setDeleteError(''); }} aria-label={`Delete ${p.title}`}>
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
        title={`Delete "${deleteTarget?.title}"?`}
        body={deleteError || 'This permanently removes the package. If any trip still references it, deletion will be refused — unpublish it instead.'}
        confirmLabel="Delete"
        danger
        busy={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
