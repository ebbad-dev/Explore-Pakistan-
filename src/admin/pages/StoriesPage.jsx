import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { STORY_CATEGORIES } from '../../data/stories.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

export function StoriesPage() {
  const { notify } = useAdmin();
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [isPublished, setIsPublished] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const load = () => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAdminStories({ q: q || undefined, category: category || undefined, isPublished: isPublished || undefined, page, limit: 20 }, { signal: controller.signal })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  };

  useEffect(() => load(), [q, category, isPublished, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const togglePublished = async (story) => {
    try {
      const updated = await adminApi.updateStory(story._id, { isPublished: !story.isPublished });
      setItems((list) => list.map((s) => (s._id === story._id ? updated : s)));
      notify(updated.isPublished ? 'Story published.' : 'Story unpublished.');
    } catch (err) {
      notify(err.message || 'Could not update publication status.', { tone: 'error' });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await adminApi.deleteStory(deleteTarget._id);
      notify('Story deleted.');
      setDeleteTarget(null);
      load();
    } catch (err) {
      setDeleteError(err.message || 'Could not delete this story.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>Stories</h1>

      <div className="admin-toolbar">
        <input className="form-control" placeholder="Search by title…" value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} />
        <select className="form-select" value={category} onChange={(e) => { setPage(1); setCategory(e.target.value); }}>
          <option value="">All categories</option>
          {STORY_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <select className="form-select" value={isPublished} onChange={(e) => { setPage(1); setIsPublished(e.target.value); }}>
          <option value="">All statuses</option>
          <option value="true">Published</option>
          <option value="false">Unpublished</option>
        </select>
        <div className="admin-toolbar-spacer" />
        <Link to="/admin/stories/new" className="btn btn-primary">
          <Plus size={16} aria-hidden="true" /> New story
        </Link>
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading stories…" /> : null}
      {state === 'error' ? <AdminState icon={AlertCircle} title="Couldn't load stories">Check your connection and try again.</AdminState> : null}

      {state === 'ready' ? (
        <>
          <DataTable
            rows={items}
            emptyMessage="No stories match these filters."
            columns={[
              { key: 'title', header: 'Title', render: (s) => <strong>{s.title}</strong> },
              { key: 'category', header: 'Category', render: (s) => STORY_CATEGORIES.find((c) => c.id === s.category)?.label || s.category },
              { key: 'status', header: 'Status', render: (s) => <StatusBadge published={s.isPublished} /> },
              { key: 'featured', header: 'Featured', render: (s) => (s.featured ? 'Yes' : '—') },
              {
                key: 'actions',
                header: '',
                render: (s) => (
                  <div className="admin-row-actions">
                    <Link to={`/admin/stories/${s._id}`} className="btn btn-sm btn-ghost" aria-label={`Edit ${s.title}`}>
                      <Pencil size={14} aria-hidden="true" />
                    </Link>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => togglePublished(s)}>
                      {s.isPublished ? 'Unpublish' : 'Publish'}
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setDeleteTarget(s); setDeleteError(''); }} aria-label={`Delete ${s.title}`}>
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
        body={deleteError || 'This permanently removes the story. Consider unpublishing instead if it may still be linked to.'}
        confirmLabel="Delete"
        danger
        busy={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
