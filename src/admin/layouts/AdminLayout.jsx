import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { BookOpen, Briefcase, CreditCard, ExternalLink, History, LayoutGrid, LogOut, MapPin, Menu, Package, Send, Star, Users, X } from 'lucide-react';
import { useAdmin } from '../context/AdminContext.jsx';
import { ToastRegion } from '../components/Toast.jsx';

const NAV_GROUPS = [
  {
    id: 'overview',
    title: 'Overview',
    items: [{ to: '/admin', label: 'Dashboard', icon: LayoutGrid, end: true }],
  },
  {
    id: 'operations',
    title: 'Operations',
    items: [
      { to: '/admin/booking-requests', label: 'Booking inquiries', icon: Send },
      { to: '/admin/supplier-enquiries', label: 'Supplier enquiries', icon: Send },
      { to: '/admin/reviews', label: 'Reviews', icon: Star },
    ],
  },
  {
    id: 'catalogue',
    title: 'Catalogue',
    items: [
      { to: '/admin/destinations', label: 'Destinations', icon: MapPin },
      { to: '/admin/packages', label: 'Tour packages', icon: Package },
      { to: '/admin/stories', label: 'Stories', icon: BookOpen },
      { to: '/admin/suppliers', label: 'Suppliers', icon: Briefcase },
    ],
  },
  {
    id: 'oversight',
    title: 'Oversight',
    items: [
      { to: '/admin/memberships', label: 'Memberships', icon: CreditCard },
      { to: '/admin/payments', label: 'Payments', icon: CreditCard },
      { to: '/admin/users', label: 'Users', icon: Users },
      { to: '/admin/audit-logs', label: 'Audit logs', icon: History },
    ],
  },
];

export function AdminLayout({ children }) {
  const { profile, toasts, dismissToast, onSignOut } = useAdmin();
  const [navOpen, setNavOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const navigate = useNavigate();
  const { pathname, key } = useLocation();
  const navigationType = useNavigationType();
  const sidebarRef = useRef(null);
  const toggleRef = useRef(null);
  const mainRef = useRef(null);
  const previousPath = useRef(pathname);
  const focusMainOnClose = useRef(false);

  // While the drawer is open the page behind it is inert, so keyboard focus can never land underneath the overlay.
  useEffect(() => {
    mainRef.current?.toggleAttribute('inert', navOpen);
    if (!navOpen) {
      if (focusMainOnClose.current) {
        focusMainOnClose.current = false;
        mainRef.current?.focus({ preventScroll: true });
      }
      return undefined;
    }

    const sidebar = sidebarRef.current;
    (sidebar?.querySelector('[aria-current="page"]') || sidebar?.querySelector('a'))?.focus();

    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setNavOpen(false);
      toggleRef.current?.focus();
    };
    // Widening past the drawer breakpoint turns it back into a static sidebar.
    const wide = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 861px)') : null;
    const onWide = (event) => { if (event.matches) setNavOpen(false); };
    document.addEventListener('keydown', onKeyDown);
    wide?.addEventListener?.('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      wide?.removeEventListener?.('change', onWide);
    };
  }, [navOpen]);

  // Only move focus on a route change when it would otherwise be lost.
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (navOpen) {
      focusMainOnClose.current = true;
      setNavOpen(false);
    } else if (!document.activeElement || document.activeElement === document.body) {
      mainRef.current?.focus({ preventScroll: true });
    }
  }, [pathname, navOpen]);

  // AppShell's pathname-keyed error boundary remounts this layout on route changes.
  useEffect(() => {
    if (navOpen || (navigationType === 'POP' && key === 'default')) return;
    const main = mainRef.current;
    if (main?.isConnected && !main.hasAttribute('inert') && (!document.activeElement || document.activeElement === document.body)) {
      main.focus({ preventScroll: true });
    }
  }, [key, navigationType, navOpen]);

  const signOut = async () => {
    if (!onSignOut || signingOut) return;
    setSigningOut(true);
    try { await onSignOut(); } finally { navigate('/', { replace: true }); }
  };

  const closeFromLink = () => {
    if (!navOpen) return;
    focusMainOnClose.current = true;
    setNavOpen(false);
  };

  return (
    <div className="admin-shell">
      <aside id="admin-sidebar" ref={sidebarRef} className={`admin-sidebar ${navOpen ? 'is-open' : ''}`}>
        <div className="admin-sidebar-brand">
          <span className="admin-sidebar-urdu" lang="ur" dir="rtl" aria-hidden="true">ایکسپلور پاکستان</span>
          <span className="admin-sidebar-title">Explore Pakistan</span>
          <span className="admin-sidebar-subtitle">Control room</span>
        </div>
        <nav className="admin-nav" aria-label="Admin sections">
          {NAV_GROUPS.map((group) => (
            <div key={group.id} className="admin-nav-group" role="group" aria-labelledby={`admin-nav-${group.id}`}>
              <span id={`admin-nav-${group.id}`} className="admin-nav-heading">{group.title}</span>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `admin-nav-link${isActive ? ' is-active' : ''}`}
                  onClick={closeFromLink}
                >
                  <item.icon size={18} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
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
            ref={toggleRef}
            type="button"
            className="admin-nav-toggle"
            onClick={() => setNavOpen((v) => !v)}
            aria-label={navOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={navOpen}
            aria-controls="admin-sidebar"
          >
            {navOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
          <div className="admin-topbar-title">Administration</div>
          <div className="admin-topbar-user" role="group" aria-label="Signed-in account">
            <span className="admin-topbar-name" title={profile.name}>{profile.name}</span>
            <span className="admin-role-pill">Admin</span>
            {profile.email === 'admin@explorepakistan.example' && <span className="admin-demo-pill" title="Public demo account: changes are switched off and travellers’ personal details are hidden, as a safeguard">Demo · view only</span>}
            {onSignOut && (
              <button type="button" className="admin-signout" onClick={signOut} disabled={signingOut} aria-label="Sign out">
                <LogOut size={16} aria-hidden="true" />
                <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
              </button>
            )}
          </div>
        </header>
        <main ref={mainRef} className="admin-content" tabIndex={-1}>{children}</main>
      </div>

      {navOpen ? <div className="admin-nav-backdrop" aria-hidden="true" onClick={() => { setNavOpen(false); toggleRef.current?.focus(); }} /> : null}

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
