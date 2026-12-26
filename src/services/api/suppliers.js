import { apiFetch } from './client.js';

// Public, read-only — mirrors the public shape server/src/modules/suppliers/ supplier.controller.js's toPublicSupplier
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
