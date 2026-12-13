import { apiFetch } from './client.js';

// Public, read-only — mirrors the public shape server/src/modules/suppliers/
// supplier.controller.js's toPublicSupplier returns (never internalNotes,
// evidenceRefs, moderationState or an unverified social profile). Kept as
// its own un-normalized shape, not mapped through normalize.js, since
// suppliers have no legacy static-array shape to stay compatible with.
export async function listSuppliers({ businessType, destination, q, page = 1, limit = 20, signal } = {}) {
  const params = new URLSearchParams();
  if (businessType) params.set('businessType', businessType);
  if (destination) params.set('destination', destination);
  if (q) params.set('q', q);
  params.set('page', String(page));
  params.set('limit', String(limit));
  return apiFetch(`/suppliers?${params.toString()}`, { signal });
}

export async function getSupplier(id, { signal } = {}) {
  return apiFetch(`/suppliers/${id}`, { signal });
}
