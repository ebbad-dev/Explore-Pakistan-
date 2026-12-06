import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { useAdmin } from '../context/AdminContext.jsx';
import { AdminState } from '../components/AdminState.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

export function UserDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify, profile } = useAdmin();

  const [state, setState] = useState('loading');
  const [user, setUser] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    const controller = new AbortController();
    setState('loading');
    adminApi.getAdminUser(id, { signal: controller.signal })
      .then((u) => { setUser(u); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  };

  useEffect(() => load(), [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading user…" />;
  if (state === 'error' || !user) return <AdminState icon={AlertCircle} title="Couldn't load this user" />;

  const isSelf = user.email === profile.email;
  const nextStatus = user.accountStatus === 'active' ? 'suspended' : 'active';

  const confirmStatusChange = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await adminApi.updateUserStatus(user._id, nextStatus);
      setUser(updated);
      notify(nextStatus === 'suspended' ? 'Account suspended.' : 'Account reactivated.');
      setConfirmOpen(false);
    } catch (err) {
      setError(err.message || 'Could not update this account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-page">
      <h1>{user.name}</h1>

      <div className="admin-card" style={{ maxWidth: 560 }}>
        <dl className="admin-detail-list">
          <DetailRow label="Email" value={user.email} />
          <DetailRow label="Role" value={user.role === 'admin' ? 'Admin' : 'Traveler'} />
          <DetailRow label="Account status" value={user.accountStatus === 'active' ? 'Active' : 'Suspended'} />
          <DetailRow label="Email verified" value={user.emailVerified ? 'Yes' : 'No'} />
          <DetailRow label="Joined" value={new Date(user.createdAt).toLocaleString()} />
          <DetailRow label="Home city" value={user.profile?.homeCity || '—'} />
          <DetailRow label="Phone" value={user.profile?.phone || '—'} />
          <DetailRow label="Interests" value={user.profile?.interests?.length ? user.profile.interests.join(', ') : '—'} />
        </dl>
      </div>

      <div className="admin-form-actions">
        {user.role === 'admin' ? (
          <p className="admin-muted">Administrator accounts cannot be suspended or reactivated from this page.</p>
        ) : isSelf ? (
          <p className="admin-muted">You cannot change your own account status.</p>
        ) : (
          <button type="button" className={`btn ${nextStatus === 'suspended' ? 'btn-danger-soft' : 'btn-primary'}`} onClick={() => { setError(''); setConfirmOpen(true); }}>
            {nextStatus === 'suspended' ? 'Suspend account' : 'Reactivate account'}
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin/users')}>Back to users</button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`${nextStatus === 'suspended' ? 'Suspend' : 'Reactivate'} "${user.name}"?`}
        body={error || (nextStatus === 'suspended'
          ? 'This immediately signs the account out of every session and blocks sign-in until reactivated.'
          : 'This restores the account\'s ability to sign in.')}
        confirmLabel={nextStatus === 'suspended' ? 'Suspend' : 'Reactivate'}
        danger={nextStatus === 'suspended'}
        busy={busy}
        onConfirm={confirmStatusChange}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

function DetailRow({ label, value }) {
  return (
    <div className="admin-detail-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
