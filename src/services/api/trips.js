// Trip persistence against the Phase 6 backend. The adapters below are the
// one place that knows the server's field names differ slightly from the
// frontend's long-established local trip shape (src/utils/domain.js's
// newTrip()/newDay(), see docs/PHASE_6_AUDIT.md §1/§6) — everywhere else
// in the app (TripList, TripEditor, tripBudget(), etc.) keeps reading and
// writing the exact same local shape it always has, whether the trip is
// stored in localStorage (guest) or on the server (signed in). This is
// deliberate: the brief asked for a migration, not a redesign, so nothing
// about the trip-editing UI needed to change — only where the data lives.
//
// The one real difference: `stop.destinationId` has always held a
// destination *slug* in the frontend (getDestination() takes a slug) —
// the server instead models a stop with a real destinationSlug (string)
// plus an ObjectId destinationId and a destinationName snapshot. The
// adapters translate between "destinationId holds a slug" (local shape)
// and "destinationSlug holds the slug, destinationId is a real id"
// (server shape) so neither side has to know about the other's
// conventions.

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

// Translates a local trip *patch* (whatever subset of fields a caller is
// changing — see AppProvider's updateTrip) into the server's field names.
// Only touches keys that are actually present, so a partial patch stays
// partial.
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

// Guest-data import (Phase 6 migration) — each local trip's own `id`
// becomes the dedupe key (sourceLocalId) the server uses to make
// re-running an import idempotent. The server reports each imported trip
// in its own (server) shape; map those back to the local shape here so
// every other caller of this module only ever sees the local convention.
export async function importTrips(localTrips, { signal } = {}) {
  const trips = localTrips.map((trip) => ({ ...patchToServer(trip), id: trip.id }));
  const result = await mutateWithCsrf('/trips/import', { body: { trips }, signal });
  return {
    ...result,
    imported: result.imported.map((r) => ({ ...r, trip: tripFromServer(r.trip) })),
  };
}
