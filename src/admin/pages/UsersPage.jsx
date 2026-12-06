import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Eye, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

function AccountStatusBadge({ status }) {
  return (
    <span className={`admin-badge ${status === 'active' ? 'admin-badge-published' : 'admin-badge-draft'}`}>
      {status === 'active' ? 'Active' : 'Suspended'}
    </span>
  );
}

export function UsersPage() {
  const { notify, profile } = useAdmin();
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [accountStatus, setAccountStatus] = useState('');
  const [page, setPage] = useState(1);
  const [statusTarget, setStatusTarget] = useState(null); // { user, nextStatus }
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState('');

  const load = () => {
    const controller = new AbortController();
    setState('loading');
    adminApi.listAdminUsers({ q: q || undefined, role: role || undefined, accountStatus: accountStatus || undefined, page, limit: 20 }, { signal: controller.signal })
      .then((data) => { setItems(data.items); setPagination(data.pagination); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  };

  useEffect(() => load(), [q, role, accountStatus, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const askStatusChange = (user, nextStatus) => {
    setStatusError('');
    setStatusTarget({ user, nextStatus });
  };

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    const { user, nextStatus } = statusTarget;
    setStatusBusy(true);
    setStatusError('');
    try {
      const updated = await adminApi.updateUserStatus(user._id, nextStatus);
      setItems((list) => list.map((u) => (u._id === user._id ? updated : u)));
      notify(nextStatus === 'suspended' ? 'Account suspended.' : 'Account reactivated.');
      setStatusTarget(null);
    } catch (err) {
      setStatusError(err.message || 'Could not update this account.');
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>Users</h1>

      <div className="admin-toolbar">
        <input className="form-control" placeholder="Search by name or email…" value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} />
        <select className="form-select" value={role} onChange={(e) => { setPage(1); setRole(e.target.value); }}>
          <option value="">All roles</option>
          <option value="traveler">Traveler</option>
          <option value="admin">Admin</option>
        </select>
        <select className="form-select" value={accountStatus} onChange={(e) => { setPage(1); setAccountStatus(e.target.value); }}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      {state === 'loading' ? <AdminState icon={Loader2} title="Loading users…" /> : null}
      {state === 'error' ? <AdminState icon={AlertCircle} title="Couldn't load users">Check your connection and try again.</AdminState> : null}

      {state === 'ready' ? (
        <>
          <DataTable
            rows={items}
            emptyMessage="No users match these filters."
            columns={[
              { key: 'name', header: 'Name', render: (u) => <strong>{u.name}</strong> },
              { key: 'email', header: 'Email' },
              { key: 'role', header: 'Role', render: (u) => (u.role === 'admin' ? 'Admin' : 'Traveler') },
              { key: 'status', header: 'Status', render: (u) => <AccountStatusBadge status={u.accountStatus} /> },
              { key: 'verified', header: 'Verified', render: (u) => (u.emailVerified ? 'Yes' : 'No') },
              {
                key: 'actions',
                header: '',
                render: (u) => {
                  const isSelf = u.email === profile.email;
                  return (
                    <div className="admin-row-actions">
                      <Link to={`/admin/users/${u._id}`} className="btn btn-sm btn-ghost" aria-label={`View ${u.name}`}>
                        <Eye size={14} aria-hidden="true" />
                      </Link>
                      {u.role === 'admin' ? null : isSelf ? null : (
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => askStatusChange(u, u.accountStatus === 'active' ? 'suspended' : 'active')}>
                          {u.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
                        </button>
                      )}
                    </div>
                  );
                },
              },
            ]}
          />
          <Pagination page={pagination.page} totalPages={pagination.totalPages} onChange={setPage} />
        </>
      ) : null}

      <ConfirmDialog
        open={!!statusTarget}
        title={statusTarget ? `${statusTarget.nextStatus === 'suspended' ? 'Suspend' : 'Reactivate'} "${statusTarget.user.name}"?` : ''}
        body={statusError || (statusTarget?.nextStatus === 'suspended'
          ? 'This immediately signs the account out of every session and blocks sign-in until reactivated.'
          : 'This restores the account\'s ability to sign in.')}
        confirmLabel={statusTarget?.nextStatus === 'suspended' ? 'Suspend' : 'Reactivate'}
        danger={statusTarget?.nextStatus === 'suspended'}
        busy={statusBusy}
        onConfirm={confirmStatusChange}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}
