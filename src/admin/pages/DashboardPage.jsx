import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, BookOpen, CreditCard, Loader2, MapPin, Package, Send, Star, Users } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { AdminState } from '../components/AdminState.jsx';

export function DashboardPage() {
  const [state, setState] = useState('loading');
  const [data, setData] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    adminApi.getDashboard({ signal: controller.signal })
      .then((d) => { setData(d); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, [reloadToken]);

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading dashboard…" />;
  if (state === 'error') {
    return (
      <AdminState
        icon={AlertCircle}
        title="Couldn't load the dashboard"
        actions={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setReloadToken((t) => t + 1)}>Try again</button>}
      >
        Check your connection and try again.
      </AdminState>
    );
  }

  const { users, destinations, packages, stories, bookingRequests, supplierEnquiries, reviews, memberships, recentActivity } = data;

  // Booking and supplier lists don't read a status from the URL, so their
  // links open the whole list and say so.
  const queues = [
    {
      key: 'bookings',
      label: 'Pending booking inquiries',
      count: bookingRequests.pending,
      to: '/admin/booking-requests',
      action: 'Open booking queue',
      note: 'Opens all inquiries. Choose Pending in the status filter.',
    },
    supplierEnquiries ? {
      key: 'suppliers',
      label: 'Pending supplier enquiries',
      count: supplierEnquiries.pending,
      to: '/admin/supplier-enquiries',
      action: 'Open supplier queue',
      note: 'Opens all enquiries. Choose Pending in the status filter.',
    } : null,
    reviews ? {
      key: 'reviews',
      label: 'Reviews awaiting moderation',
      count: reviews.pending,
      to: '/admin/reviews?status=pending',
      action: 'Moderate pending reviews',
      note: 'Opens the list filtered to pending.',
    } : null,
  ].filter(Boolean);

  return (
    <div className="admin-page">
      <p className="admin-urdu" lang="ur" dir="rtl" aria-hidden="true">کنٹرول روم</p>
      <h1>Dashboard</h1>

      <section className="admin-queue" aria-labelledby="admin-queue-title">
        <h2 id="admin-queue-title">Needs attention</h2>
        <ul className="admin-queue-list">
          {queues.map((q) => (
            <li key={q.key} className={`admin-queue-item${q.count > 0 ? ' has-pending' : ''}`}>
              <span className="admin-queue-count">{Number.isFinite(q.count) ? q.count : '—'}</span>
              <div className="admin-queue-body">
                <h3>{q.label}</h3>
                <p>{Number.isFinite(q.count) ? q.note : `Count unavailable. ${q.note}`}</p>
              </div>
              <Link to={q.to} className="admin-queue-link">
                <span>{q.action}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <h2 className="admin-section-title">Totals</h2>
      <div className="admin-stat-grid">
        <StatCard icon={Users} label="Users" value={users.total} meta={`${users.active} active · ${users.suspended} suspended`} to="/admin/users" />
        <StatCard icon={MapPin} label="Destinations" value={destinations.total} meta={`${destinations.published} published · ${destinations.unpublished} unpublished`} to="/admin/destinations" />
        <StatCard icon={Package} label="Tour packages" value={packages.total} meta={`${packages.published} published · ${packages.unpublished} unpublished`} to="/admin/packages" />
        <StatCard icon={BookOpen} label="Stories" value={stories.total} meta={`${stories.published} published · ${stories.unpublished} unpublished`} />
        <StatCard icon={Send} label="Booking inquiries" value={bookingRequests.total} meta={`${bookingRequests.pending} pending · ${bookingRequests.confirmed} confirmed`} to="/admin/booking-requests" />
        {supplierEnquiries ? (
          <StatCard
            icon={Send}
            label="Supplier enquiries"
            value={supplierEnquiries.total}
            meta={`${supplierEnquiries.pending} pending · ${supplierEnquiries.supplierContacted} supplier contacted`}
            to="/admin/supplier-enquiries"
          />
        ) : null}
        {/* Missing/failed review statistics never break the rest of the
            dashboard — this card simply doesn't render rather than reading
            undefined fields or showing a fabricated zero. */}
        {reviews ? (
          <StatCard
            icon={Star}
            label="Reviews"
            value={reviews.total}
            meta={`${reviews.pending} pending · ${reviews.published} published · ${reviews.rejected} rejected`}
            to="/admin/reviews?status=pending"
          />
        ) : null}
        {memberships ? (
          <StatCard
            icon={CreditCard}
            label="Active memberships"
            value={memberships.active}
            meta={`PKR ${memberships.completedPaymentsTotal.toLocaleString('en-PK')} from ${memberships.completedPaymentsCount} completed payment${memberships.completedPaymentsCount === 1 ? '' : 's'}`}
            to="/admin/memberships"
          />
        ) : null}
      </div>

      <section className="admin-card" style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h2>Recent booking inquiries</h2>
          <Link to="/admin/booking-requests" className="btn-link-plain">View all</Link>
        </div>
        {bookingRequests.recent.length === 0 ? (
          <p className="admin-muted">{bookingRequests.total === 0 ? "No inquiries have been submitted yet." : "No recent booking inquiries to display."}</p>
        ) : (
          <ul className="admin-activity-list">
            {bookingRequests.recent.map((r) => (
              <li key={r.id}>
                <span className="admin-activity-summary">{r.requestNumber} — {r.packageTitle}</span>
                <span className="admin-activity-meta">{r.status} · {new Date(r.createdAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {supplierEnquiries ? (
        <section className="admin-card" style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2>Recent supplier enquiries</h2>
            <Link to="/admin/supplier-enquiries" className="btn-link-plain">View all</Link>
          </div>
          {supplierEnquiries.recent.length === 0 ? (
            <p className="admin-muted">{supplierEnquiries.total === 0 ? "No supplier enquiries have been submitted yet." : "No recent supplier enquiries to display."}</p>
          ) : (
            <ul className="admin-activity-list">
              {supplierEnquiries.recent.map((r) => (
                <li key={r.id}>
                  <span className="admin-activity-summary">{r.enquiryNumber} — {r.supplierName}</span>
                  <span className="admin-activity-meta">{r.status} · {new Date(r.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <section className="admin-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h2>Recent administrative activity</h2>
          <Link to="/admin/audit-logs" className="btn-link-plain">View all</Link>
        </div>
        {recentActivity.length === 0 ? (
          <p className="admin-muted">Nothing has been logged yet.</p>
        ) : (
          <ul className="admin-activity-list">
            {recentActivity.map((entry) => (
              <li key={entry.id}>
                <span className="admin-activity-summary">{entry.summary}</span>
                <span className="admin-activity-meta">
                  {entry.actor ? entry.actor.name : 'Unknown administrator'} · {new Date(entry.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, meta, to }) {
  const content = (
    <>
      <Icon size={22} aria-hidden="true" />
      <div>
        <div className="admin-stat-value">{value}</div>
        <div className="admin-stat-label">{label}</div>
        <div className="admin-stat-meta">{meta}</div>
      </div>
    </>
  );
  return to ? <Link to={to} className="admin-stat-card is-link">{content}</Link> : <div className="admin-stat-card">{content}</div>;
}
