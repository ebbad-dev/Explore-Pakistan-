// Membership/payment API client (Phase 13). Mirrors supplierEnquiries.js's
// conventions — every call requires a signed-in session.

import { apiFetch } from './client.js';
import { mutateWithCsrf, getCsrfToken } from './csrf.js';

export function getMyMembership({ signal } = {}) {
  return apiFetch('/memberships/me', { signal });
}

export async function checkout(planId, { idempotencyKey, signal } = {}) {
  const csrfToken = await getCsrfToken({ signal });
  return apiFetch('/memberships/checkout', {
    method: 'POST',
    body: { planId },
    signal,
    headers: {
      'x-csrf-token': csrfToken,
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
  });
}

export function getPayment(id, { signal } = {}) {
  return apiFetch(`/memberships/payments/${id}`, { signal });
}

export function verifyPayment(id, { signal } = {}) {
  return mutateWithCsrf(`/memberships/payments/${id}/verify`, { body: {}, signal });
}

export function newIdempotencyKey() {
  return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
