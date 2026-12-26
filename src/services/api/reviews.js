// Customer review API client.

import { apiFetch, fetchAllPages } from './client.js';
import { mutateWithCsrf } from './csrf.js';

function toQueryString(params = {}) {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export function fetchDestinationReviews(destinationSlug, params = {}, { signal } = {}) {
  return apiFetch(`/reviews/destination/${encodeURIComponent(destinationSlug)}${toQueryString(params)}`, { signal });
}

export function listMyReviews(params = {}, { signal } = {}) {
  return apiFetch(`/reviews/my${toQueryString(params)}`, { signal });
}

export function createReview(fields, { signal } = {}) {
  return mutateWithCsrf('/reviews', { method: 'POST', body: fields, signal });
}

export function updateReview(id, fields, { signal } = {}) {
  return mutateWithCsrf(`/reviews/${id}`, { method: 'PATCH', body: fields, signal });
}

export function deleteReview(id, { signal } = {}) {
  return mutateWithCsrf(`/reviews/${id}`, { method: 'DELETE', signal });
}

// The public API deliberately never exposes an `isOwner` flag or any user identifier to avoid an optional-auth refactor
export async function findMyReviewForDestination(destinationSlug, { signal } = {}) {
  const items = await fetchAllPages('/reviews/my', { signal, limit: 50 });
  return items.find((r) => r.destination?.slug === destinationSlug) || null;
}
