// Booking-inquiry API client.

import { apiFetch } from './client.js';
import { mutateWithCsrf, getCsrfToken } from './csrf.js';

export async function createBookingRequest(fields, { idempotencyKey, signal } = {}) {
  const csrfToken = await getCsrfToken({ signal });
  return apiFetch('/booking-requests', {
    method: 'POST',
    body: fields,
    signal,
    headers: {
      'x-csrf-token': csrfToken,
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
  });
}

export async function listMyBookingRequests(params = {}, { signal } = {}) {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  const qs = parts.length ? `?${parts.join('&')}` : '';
  return apiFetch(`/booking-requests/my${qs}`, { signal });
}

export function getMyBookingRequest(id, { signal } = {}) {
  return apiFetch(`/booking-requests/${id}`, { signal });
}

export function cancelMyBookingRequest(id, reason, { signal } = {}) {
  return mutateWithCsrf(`/booking-requests/${id}/cancel`, { body: { reason: reason || '' }, signal });
}

// A fresh key per *new* inquiry attempt — generated once when the form is opened/reset
export function newIdempotencyKey() {
  return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
