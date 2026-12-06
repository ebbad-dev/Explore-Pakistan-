// Customer review API client (Phase 9E, on top of the Phase 9C backend).
// Every mutation goes through the same CSRF-then-mutate sequencing as every
// other service module here (see csrf.js).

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

// The public API deliberately never exposes an `isOwner` flag or any user
// identifier (Phase 9C's documented decision — see review.routes.js on the
// backend) to avoid an optional-auth refactor for one cosmetic field. The
// only way to find "my review of this destination" is to walk the
// authenticated GET /reviews/my list and match on the server-resolved
// destination reference it returns.
//
// /reviews/my is paginated and has no destinationSlug filter, so this walks
// every page — reusing client.js's existing fetchAllPages, the same bounded
// pagination-walking already used for the destinations/packages catalogue.
// This is bounded and efficient for this catalogue's actual size: a review
// requires the unique {userId, destinationId} index, so one traveler can
// have at most one review per destination that exists — i.e. at most as
// many reviews as there are destinations in the catalogue (a small, fixed
// set, not an unbounded collection), walked at 50 per page.
export async function findMyReviewForDestination(destinationSlug, { signal } = {}) {
  const items = await fetchAllPages('/reviews/my', { signal, limit: 50 });
  return items.find((r) => r.destination?.slug === destinationSlug) || null;
}
