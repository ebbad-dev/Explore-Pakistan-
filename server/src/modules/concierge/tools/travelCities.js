// A deliberate, minimal, hand-synced duplication of src/data/taxonomy.js's `CITIES` array and src/utils/domain.js's
export const TRAVEL_CITIES = [
  { id: 'islamabad', name: 'Islamabad', lat: 33.6844, lng: 73.0479 },
  { id: 'lahore', name: 'Lahore', lat: 31.5204, lng: 74.3587 },
  { id: 'karachi', name: 'Karachi', lat: 24.8607, lng: 67.0011 },
  { id: 'peshawar', name: 'Peshawar', lat: 34.0151, lng: 71.5249 },
  { id: 'multan', name: 'Multan', lat: 30.1575, lng: 71.5249 },
];

// Straight-line distance in kilometres — identical formula to domain.js's haversineKm.
function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Resolves a free-text origin against the known, small city list — returns null for anything not in this short list
export function resolveTravelCity(originText) {
  if (!originText) return null;
  const normalized = originText.trim().toLowerCase();
  return TRAVEL_CITIES.find((c) => c.id === normalized || c.name.toLowerCase() === normalized) || null;
}

export function straightLineKm(cityA, destinationCoordinates) {
  return haversineKm(cityA, destinationCoordinates);
}
