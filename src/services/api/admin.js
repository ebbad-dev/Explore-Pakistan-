// Centralized client for the Phase 7 admin APIs (server/src/modules/admin).
// Every call here hits an endpoint that requires authenticate+authorize('admin')
// on the server — this module adds no client-side enforcement of its own,
// since the brief is explicit that frontend route protection is UX only.

import { API_BASE_URL, ApiError, apiFetch } from './client.js';
import { mutateWithCsrf, getCsrfToken } from './csrf.js';

function qs(params = {}) {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export function getDashboard({ signal } = {}) {
  return apiFetch('/admin/dashboard', { signal });
}

export function listAuditLogs(params = {}, { signal } = {}) {
  return apiFetch(`/admin/audit-logs${qs(params)}`, { signal });
}

// --- Destinations ---

export function listAdminDestinations(params = {}, { signal } = {}) {
  return apiFetch(`/admin/destinations${qs(params)}`, { signal });
}

export function getAdminDestination(id, { signal } = {}) {
  return apiFetch(`/admin/destinations/${id}`, { signal });
}

export function createDestination(body, { signal } = {}) {
  return mutateWithCsrf('/admin/destinations', { body, signal });
}

export function updateDestination(id, body, { signal } = {}) {
  return mutateWithCsrf(`/admin/destinations/${id}`, { method: 'PATCH', body, signal });
}

export function deleteDestination(id, { signal } = {}) {
  return mutateWithCsrf(`/admin/destinations/${id}`, { method: 'DELETE', signal });
}

// --- Packages ---

export function listAdminPackages(params = {}, { signal } = {}) {
  return apiFetch(`/admin/packages${qs(params)}`, { signal });
}

export function getAdminPackage(id, { signal } = {}) {
  return apiFetch(`/admin/packages/${id}`, { signal });
}

export function createPackage(body, { signal } = {}) {
  return mutateWithCsrf('/admin/packages', { body, signal });
}

export function updatePackage(id, body, { signal } = {}) {
  return mutateWithCsrf(`/admin/packages/${id}`, { method: 'PATCH', body, signal });
}

export function deletePackage(id, { signal } = {}) {
  return mutateWithCsrf(`/admin/packages/${id}`, { method: 'DELETE', signal });
}

// --- Users ---

export function listAdminUsers(params = {}, { signal } = {}) {
  return apiFetch(`/admin/users${qs(params)}`, { signal });
}

export function getAdminUser(id, { signal } = {}) {
  return apiFetch(`/admin/users/${id}`, { signal });
}

export function updateUserStatus(id, accountStatus, { signal } = {}) {
  return mutateWithCsrf(`/admin/users/${id}/status`, { method: 'PATCH', body: { accountStatus }, signal });
}

// --- Stories ---

export function listAdminStories(params = {}, { signal } = {}) {
  return apiFetch(`/admin/stories${qs(params)}`, { signal });
}

export function getAdminStory(id, { signal } = {}) {
  return apiFetch(`/admin/stories/${id}`, { signal });
}

export function createStory(body, { signal } = {}) {
  return mutateWithCsrf('/admin/stories', { body, signal });
}

export function updateStory(id, body, { signal } = {}) {
  return mutateWithCsrf(`/admin/stories/${id}`, { method: 'PATCH', body, signal });
}

export function deleteStory(id, { signal } = {}) {
  return mutateWithCsrf(`/admin/stories/${id}`, { method: 'DELETE', signal });
}

// --- Images (Cloudinary, admin-only) ---

// A plain multipart POST, not JSON — apiFetch always JSON.stringifies its
// body, so this bypasses it and talks to the server the same way
// mutateWithCsrf does (fresh CSRF token immediately before the mutation),
// but builds the fetch call itself to send FormData.
export async function uploadImage(file, { signal } = {}) {
  const csrfToken = await getCsrfToken({ signal });
  const form = new FormData();
  form.append('image', file);

  let res;
  try {
    res = await fetch(`${API_BASE_URL}/admin/images`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'x-csrf-token': csrfToken },
      body: form,
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  let responseBody;
  try {
    responseBody = await res.json();
  } catch {
    throw new ApiError('The server returned an unexpected response.', res.status);
  }
  if (!res.ok || !responseBody?.success) {
    throw new ApiError(responseBody?.message || 'Could not upload this image.', res.status, responseBody?.errors || []);
  }
  return responseBody.data;
}

export function deleteImage(publicId, { signal } = {}) {
  return mutateWithCsrf(`/admin/images?publicId=${encodeURIComponent(publicId)}`, { method: 'DELETE', signal });
}

// --- Booking requests (Phase 8) ---

export function listAdminBookingRequests(params = {}, { signal } = {}) {
  return apiFetch(`/admin/booking-requests${qs(params)}`, { signal });
}

export function getAdminBookingRequest(id, { signal } = {}) {
  return apiFetch(`/admin/booking-requests/${id}`, { signal });
}

export function updateBookingRequestStatus(id, body, { signal } = {}) {
  return mutateWithCsrf(`/admin/booking-requests/${id}/status`, { method: 'PATCH', body, signal });
}

export function addBookingRequestNote(id, note, { signal } = {}) {
  return mutateWithCsrf(`/admin/booking-requests/${id}/notes`, { body: { note }, signal });
}

// --- Supplier enquiries (Phase 12) ---

export function listAdminSupplierEnquiries(params = {}, { signal } = {}) {
  return apiFetch(`/admin/supplier-enquiries${qs(params)}`, { signal });
}

export function getAdminSupplierEnquiry(id, { signal } = {}) {
  return apiFetch(`/admin/supplier-enquiries/${id}`, { signal });
}

export function updateSupplierEnquiryStatus(id, body, { signal } = {}) {
  return mutateWithCsrf(`/admin/supplier-enquiries/${id}/status`, { method: 'PATCH', body, signal });
}

export function addSupplierEnquiryNote(id, note, { signal } = {}) {
  return mutateWithCsrf(`/admin/supplier-enquiries/${id}/notes`, { body: { note }, signal });
}

// Deliberate, explicit, admin-only action — see
// server/src/modules/supplier-enquiries/supplierEnquiry.controller.js's
// notifySupplierForEnquiry for why this is never triggered automatically.
export function notifySupplierForEnquiry(id, { signal } = {}) {
  return mutateWithCsrf(`/admin/supplier-enquiries/${id}/notify-supplier`, { body: {}, signal });
}

// --- Reviews (Phase 9D backend, Phase 9F frontend) ---

export function listAdminReviews(params = {}, { signal } = {}) {
  return apiFetch(`/admin/reviews${qs(params)}`, { signal });
}

export function getAdminReview(id, { signal } = {}) {
  return apiFetch(`/admin/reviews/${id}`, { signal });
}

// Moderator identity and timestamp are set server-side from the session —
// never sent from here (server/src/modules/reviews/review.controller.js's
// updateReviewModerationStatus rejects them outright via its strict Zod
// schema if they were).
export function publishReview(id, { signal } = {}) {
  return mutateWithCsrf(`/admin/reviews/${id}/status`, { method: 'PATCH', body: { status: 'published' }, signal });
}

export function rejectReview(id, reason, { signal } = {}) {
  return mutateWithCsrf(`/admin/reviews/${id}/status`, { method: 'PATCH', body: { status: 'rejected', reason }, signal });
}

export function deleteAdminReview(id, { signal } = {}) {
  return mutateWithCsrf(`/admin/reviews/${id}`, { method: 'DELETE', signal });
}

// --- Suppliers & source evidence (Phase 11A backend, Phase 11B frontend) ---
// Every status field below (identityStatus, governmentRegistrationStatus,
// licenceStatus, partnershipStatus, moderationState, isPublished) is set
// only by an explicit admin choice sent here — never inferred client-side
// from, say, officialWebsite being non-empty. See
// server/src/modules/suppliers/supplier.model.js for the enforcement this
// mirrors.

export function listAdminSuppliers(params = {}, { signal } = {}) {
  return apiFetch(`/admin/suppliers${qs(params)}`, { signal });
}

export function getAdminSupplier(id, { signal } = {}) {
  return apiFetch(`/admin/suppliers/${id}`, { signal });
}

export function createSupplier(body, { signal } = {}) {
  return mutateWithCsrf('/admin/suppliers', { body, signal });
}

export function updateSupplier(id, body, { signal } = {}) {
  return mutateWithCsrf(`/admin/suppliers/${id}`, { method: 'PATCH', body, signal });
}

// A separate call from updateSupplier on purpose — mirrors the server's
// own separate /publish endpoint and schema, which is the only path that
// can set isPublished (server/src/modules/suppliers/supplier.controller.js).
export function setSupplierPublished(id, isPublished, { signal } = {}) {
  return mutateWithCsrf(`/admin/suppliers/${id}/publish`, { method: 'PATCH', body: { isPublished }, signal });
}

export function attachSupplierEvidence(id, body, { signal } = {}) {
  return mutateWithCsrf(`/admin/suppliers/${id}/evidence`, { body, signal });
}

export function detachSupplierEvidence(id, evidenceId, { signal } = {}) {
  return mutateWithCsrf(`/admin/suppliers/${id}/evidence/${evidenceId}`, { method: 'DELETE', signal });
}

// --- Memberships & payments (Phase 13) ---

export function listAdminMemberships(params = {}, { signal } = {}) {
  return apiFetch(`/admin/memberships${qs(params)}`, { signal });
}

export function listAdminPayments(params = {}, { signal } = {}) {
  return apiFetch(`/admin/payments${qs(params)}`, { signal });
}

export function getAdminPayment(id, { signal } = {}) {
  return apiFetch(`/admin/payments/${id}`, { signal });
}

// Records that a refund was issued elsewhere (the provider's own
// dashboard/support channel) — see
// server/src/modules/memberships/membership.controller.js's
// recordPaymentRefund comment for why this never calls a provider refund
// API itself.
export function recordPaymentRefund(id, body, { signal } = {}) {
  return mutateWithCsrf(`/admin/payments/${id}/refund`, { body, signal });
}
