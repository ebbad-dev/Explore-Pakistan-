import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { BookOpen, Briefcase, CreditCard, ExternalLink, History, LayoutGrid, MapPin, Menu, Package, Send, Star, Users, X } from 'lucide-react';
import { useAdmin } from '../context/AdminContext.jsx';
import { ToastRegion } from '../components/Toast.jsx';

const NAV = [
  { to: '/admin', label: 'Dashboard', icon: LayoutGrid, end: true },
  { to: '/admin/destinations', label: 'Destinations', icon: MapPin },
  { to: '/admin/packages', label: 'Tour packages', icon: Package },
  { to: '/admin/stories', label: 'Stories', icon: BookOpen },
  { to: '/admin/suppliers', label: 'Suppliers', icon: Briefcase },
  { to: '/admin/booking-requests', label: 'Booking inquiries', icon: Send },
  { to: '/admin/supplier-enquiries', label: 'Supplier enquiries', icon: Send },
  { to: '/admin/reviews', label: 'Reviews', icon: Star },
  { to: '/admin/memberships', label: 'Memberships', icon: CreditCard },
  { to: '/admin/payments', label: 'Payments', icon: CreditCard },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/audit-logs', label: 'Audit logs', icon: History },
];

export function AdminLayout({ children }) {
  const { profile, toasts, dismissToast } = useAdmin();
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${navOpen ? 'is-open' : ''}`}>
        <div className="admin-sidebar-brand">
          <span className="admin-sidebar-title">Explore Pakistan</span>
          <span className="admin-sidebar-subtitle">Administration</span>
        </div>
        <nav className="admin-nav" aria-label="Admin sections">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `admin-nav-link${isActive ? ' is-active' : ''}`}
              onClick={() => setNavOpen(false)}
            >
              <item.icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <Link to="/" className="admin-nav-exit">
          <ExternalLink size={16} aria-hidden="true" />
          <span>View public site</span>
        </Link>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <button
            type="button"
            className="admin-nav-toggle"
            onClick={() => setNavOpen((v) => !v)}
            aria-label={navOpen ? 'Close navigation' : 'Open navigation'}
          >
            {navOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
          <div className="admin-topbar-title">Administration</div>
          <div className="admin-topbar-user">
            <span>{profile.name}</span>
            <span className="admin-role-pill">Admin</span>
          </div>
        </header>
        <main className="admin-content">{children}</main>
      </div>

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
