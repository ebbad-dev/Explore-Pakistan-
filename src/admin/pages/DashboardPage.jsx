import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, BookOpen, CreditCard, Loader2, MapPin, Package, Send, Star, Users } from 'lucide-react';
import * as adminApi from '../../services/api/admin.js';
import { AdminState } from '../components/AdminState.jsx';

export function DashboardPage() {
  const [state, setState] = useState('loading');
  const [data, setData] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    adminApi.getDashboard({ signal: controller.signal })
      .then((d) => { setData(d); setState('ready'); })
      .catch((err) => { if (err.name === 'AbortError') return; setState('error'); });
    return () => controller.abort();
  }, []);

  if (state === 'loading') return <AdminState icon={Loader2} title="Loading dashboard…" />;
  if (state === 'error') {
    return <AdminState icon={AlertCircle} title="Couldn't load the dashboard">Check your connection and try again.</AdminState>;
  }

  const { users, destinations, packages, stories, bookingRequests, supplierEnquiries, reviews, memberships, recentActivity } = data;

  return (
    <div className="admin-page">
      <h1>Dashboard</h1>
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
          <p className="admin-muted">No inquiries have been submitted yet.</p>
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
            <p className="admin-muted">No supplier enquiries have been submitted yet.</p>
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
