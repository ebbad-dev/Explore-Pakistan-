// Supplier-enquiry API client (Phase 12). Mirrors bookingRequests.js
// exactly — every call requires a signed-in session, and every mutation
// goes through the same CSRF-then-mutate sequencing.

import { apiFetch } from './client.js';
import { mutateWithCsrf, getCsrfToken } from './csrf.js';

export async function createSupplierEnquiry(fields, { idempotencyKey, signal } = {}) {
  const csrfToken = await getCsrfToken({ signal });
  return apiFetch('/supplier-enquiries', {
    method: 'POST',
    body: fields,
    signal,
    headers: {
      'x-csrf-token': csrfToken,
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
  });
}

export async function listMySupplierEnquiries(params = {}, { signal } = {}) {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  const qs = parts.length ? `?${parts.join('&')}` : '';
  return apiFetch(`/supplier-enquiries/my${qs}`, { signal });
}

export function getMySupplierEnquiry(id, { signal } = {}) {
  return apiFetch(`/supplier-enquiries/${id}`, { signal });
}

export function cancelMySupplierEnquiry(id, reason, { signal } = {}) {
  return mutateWithCsrf(`/supplier-enquiries/${id}/cancel`, { body: { reason: reason || '' }, signal });
}

// A fresh key per *new* enquiry attempt — same pattern as
// bookingRequests.js's newIdempotencyKey.
export function newIdempotencyKey() {
  return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
