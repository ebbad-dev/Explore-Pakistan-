import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminContext } from './context/AdminContext.jsx';
import { useToasts } from './hooks/useToasts.js';
import { AdminLayout } from './layouts/AdminLayout.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { DestinationsPage } from './pages/DestinationsPage.jsx';
import { DestinationFormPage } from './pages/DestinationFormPage.jsx';
import { PackagesPage } from './pages/PackagesPage.jsx';
import { PackageFormPage } from './pages/PackageFormPage.jsx';
import { StoriesPage } from './pages/StoriesPage.jsx';
import { StoryFormPage } from './pages/StoryFormPage.jsx';
import { UsersPage } from './pages/UsersPage.jsx';
import { UserDetailPage } from './pages/UserDetailPage.jsx';
import { AuditLogsPage } from './pages/AuditLogsPage.jsx';
import { BookingRequestsPage } from './pages/BookingRequestsPage.jsx';
import { BookingRequestDetailPage } from './pages/BookingRequestDetailPage.jsx';
import { ReviewsPage } from './pages/ReviewsPage.jsx';
import { ReviewDetailPage } from './pages/ReviewDetailPage.jsx';
import { SuppliersPage } from './pages/SuppliersPage.jsx';
import { SupplierFormPage } from './pages/SupplierFormPage.jsx';
import { SupplierDetailPage } from './pages/SupplierDetailPage.jsx';
import { SupplierEnquiriesPage } from './pages/SupplierEnquiriesPage.jsx';
import { SupplierEnquiryDetailPage } from './pages/SupplierEnquiryDetailPage.jsx';
import { MembershipsPage } from './pages/MembershipsPage.jsx';
import { PaymentsPage } from './pages/PaymentsPage.jsx';
import { PaymentDetailPage } from './pages/PaymentDetailPage.jsx';
import { ReportsExportPage } from './pages/ReportsExportPage.jsx';
import './admin.css';

// Frontend route protection is UX only — every admin API call this area makes is independently rejected server-side
function RequireAdmin({ profile, children }) {
  if (!profile.signedIn) {
    return (
      <div className="admin-denied">
        <h1>Sign in required</h1>
        <p>You need to sign in with an administrator account to view this page.</p>
        <a className="btn btn-primary" href="/account">Go to sign in</a>
      </div>
    );
  }
  if (profile.role !== 'admin') {
    return (
      <div className="admin-denied">
        <h1>Administrators only</h1>
        <p>Your account does not have administrator access.</p>
        <a className="btn btn-primary" href="/">Return to the site</a>
      </div>
    );
  }
  return children;
}

// Rendered directly by src/main.jsx's AppShell, so the <Routes> below match against the full browser pathname rather than
export function AdminApp({ profile, onSignOut }) {
  const { toasts, notify, dismissToast } = useToasts();
  // The public demo admin is read-only: say so plainly whenever the server refuses a change.
  useEffect(() => {
    const onGuard = (e) => notify(e.detail || 'The demo admin is view-only. This is a safeguard, not an error.', { tone: 'guard', duration: 7000 });
    window.addEventListener('ep:guardrail', onGuard);
    return () => window.removeEventListener('ep:guardrail', onGuard);
  }, [notify]);

  return (
    <AdminContext.Provider value={{ profile, notify, toasts, dismissToast, onSignOut }}>
      <RequireAdmin profile={profile}>
        <AdminLayout>
          <Routes>
            <Route path="/admin" element={<DashboardPage />} />
            <Route path="/admin/destinations" element={<DestinationsPage />} />
            <Route path="/admin/destinations/new" element={<DestinationFormPage />} />
            <Route path="/admin/destinations/:id" element={<DestinationFormPage />} />
            <Route path="/admin/packages" element={<PackagesPage />} />
            <Route path="/admin/packages/new" element={<PackageFormPage />} />
            <Route path="/admin/packages/:id" element={<PackageFormPage />} />
            <Route path="/admin/stories" element={<StoriesPage />} />
            <Route path="/admin/stories/new" element={<StoryFormPage />} />
            <Route path="/admin/stories/:id" element={<StoryFormPage />} />
            <Route path="/admin/users" element={<UsersPage />} />
            <Route path="/admin/users/:id" element={<UserDetailPage />} />
            <Route path="/admin/audit-logs" element={<AuditLogsPage />} />
            <Route path="/admin/booking-requests" element={<BookingRequestsPage />} />
            <Route path="/admin/booking-requests/:id" element={<BookingRequestDetailPage />} />
            <Route path="/admin/reviews" element={<ReviewsPage />} />
            <Route path="/admin/reviews/:id" element={<ReviewDetailPage />} />
            <Route path="/admin/suppliers" element={<SuppliersPage />} />
            <Route path="/admin/suppliers/new" element={<SupplierFormPage />} />
            <Route path="/admin/suppliers/:id" element={<SupplierDetailPage />} />
            <Route path="/admin/supplier-enquiries" element={<SupplierEnquiriesPage />} />
            <Route path="/admin/supplier-enquiries/:id" element={<SupplierEnquiryDetailPage />} />
            <Route path="/admin/reports" element={<ReportsExportPage />} />
            <Route path="/admin/memberships" element={<MembershipsPage />} />
            <Route path="/admin/payments" element={<PaymentsPage />} />
            <Route path="/admin/payments/:id" element={<PaymentDetailPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </AdminLayout>
      </RequireAdmin>
    </AdminContext.Provider>
  );
}
