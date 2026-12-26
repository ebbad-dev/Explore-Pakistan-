// Trip persistence against the Phase 6 backend.

import { apiFetch, fetchAllPages } from './client.js';
import { mutateWithCsrf } from './csrf.js';

function daysToServer(days) {
  return days.map((day) => ({
    id: day.id,
    notes: day.notes || '',
    stops: (day.stops || []).map((stop) => ({
      id: stop.id,
      destinationSlug: stop.destinationId, // local "destinationId" is already a slug
      note: stop.note || '',
    })),
  }));
}

function daysFromServer(days) {
  return (days || []).map((day) => ({
    id: day.id,
    notes: day.notes || '',
    stops: (day.stops || []).map((stop) => ({
      id: stop.id,
      destinationId: stop.destinationSlug, // restore the local convention
      note: stop.note || '',
    })),
  }));
}

// Translates a local trip *patch* into the server's field names.
export function patchToServer(patch) {
  const out = { ...patch };
  if ('name' in out) { out.title = out.name; delete out.name; }
  if ('days' in out) out.days = daysToServer(out.days);
  return out;
}

export function tripFromServer(doc) {
  return {
    id: doc._id,
    name: doc.title,
    startCity: doc.startCity || '',
    startDate: doc.startDate || '',
    season: doc.season || '',
    groupSize: doc.groupSize,
    budgetTarget: doc.budgetTarget || 0,
    style: doc.style || '',
    interests: doc.interests || [],
    notes: doc.notes || '',
    days: daysFromServer(doc.days),
    costs: doc.costs,
    packages: doc.packages || [],
    createdAt: doc.createdAt,
  };
}

export async function listTrips({ signal } = {}) {
  const items = await fetchAllPages('/trips', { signal, limit: 20 });
  return items.map(tripFromServer);
}

export async function getTrip(id, { signal } = {}) {
  const doc = await apiFetch(`/trips/${id}`, { signal });
  return tripFromServer(doc);
}

export async function createTrip(fields, { signal } = {}) {
  const doc = await mutateWithCsrf('/trips', { body: patchToServer(fields), signal });
  return tripFromServer(doc);
}

export async function updateTrip(id, patch, { signal } = {}) {
  const doc = await mutateWithCsrf(`/trips/${id}`, { method: 'PATCH', body: patchToServer(patch), signal });
  return tripFromServer(doc);
}

export async function deleteTrip(id, { signal } = {}) {
  await mutateWithCsrf(`/trips/${id}`, { method: 'DELETE', signal });
}

export async function duplicateTrip(id, { signal } = {}) {
  const doc = await mutateWithCsrf(`/trips/${id}/duplicate`, { signal });
  return tripFromServer(doc);
}

// Guest-data import — each local trip's own `id` becomes the dedupe key the server uses to make re-running an import
export async function importTrips(localTrips, { signal } = {}) {
  const trips = localTrips.map((trip) => ({ ...patchToServer(trip), id: trip.id }));
  const result = await mutateWithCsrf('/trips/import', { body: { trips }, signal });
  return {
    ...result,
    imported: result.imported.map((r) => ({ ...r, trip: tripFromServer(r.trip) })),
  };
}
