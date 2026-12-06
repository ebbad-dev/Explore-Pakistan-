// A deliberate, minimal, hand-synced duplication of src/data/taxonomy.js's
// `CITIES` array and src/utils/domain.js's `haversineKm()` — not an import
// of either. Both files are frontend modules (taxonomy.js imports
// `lucide-react` at module scope for an unrelated icon field; domain.js
// transitively imports taxonomy.js), so neither is resolvable in this
// backend. This mirrors the same documented trade-off already made for
// budgetTool.js/itineraryTool.js's other pure-logic re-implementations in
// Phase 10C: duplicating five tiny, rarely-changing {id, name, lat, lng}
// records is far safer than pulling a UI library into the server, or than
// silently dropping the travel-day behavior Phase 10C left as a known
// limitation (see docs/PHASE_10_AUDIT.md). If this list ever changes on
// the frontend, it must be updated here too — there is no automated sync.
export const TRAVEL_CITIES = [
  { id: 'islamabad', name: 'Islamabad', lat: 33.6844, lng: 73.0479 },
  { id: 'lahore', name: 'Lahore', lat: 31.5204, lng: 74.3587 },
  { id: 'karachi', name: 'Karachi', lat: 24.8607, lng: 67.0011 },
  { id: 'peshawar', name: 'Peshawar', lat: 34.0151, lng: 71.5249 },
  { id: 'multan', name: 'Multan', lat: 30.1575, lng: 71.5249 },
];

// Straight-line (great-circle) distance in kilometres — identical formula
// to domain.js's haversineKm(). This is explicitly NOT a road distance or
// a travel duration, and is never presented as one anywhere this is used
// (see itineraryTool.js) — it is only ever used as a rough threshold to
// decide whether a dedicated, honestly-labeled "long journey" day should
// be inserted, never as a claimed kilometre figure or driving time.
function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Resolves a free-text origin (e.g. "lahore", "Lahore", "LAHORE") against
// the known, small city list — returns null for anything not in this
// short list, rather than ever guessing at coordinates for an
// unrecognized place name.
export function resolveTravelCity(originText) {
  if (!originText) return null;
  const normalized = originText.trim().toLowerCase();
  return TRAVEL_CITIES.find((c) => c.id === normalized || c.name.toLowerCase() === normalized) || null;
}

export function straightLineKm(cityA, destinationCoordinates) {
  return haversineKm(cityA, destinationCoordinates);
}
