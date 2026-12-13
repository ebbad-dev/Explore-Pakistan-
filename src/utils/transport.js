// Road distance / travel time / fuel cost estimation (Phase 11E).
//
// No real road-network routing data or paid routing API is used here —
// per docs/PHASE_10H_AUDIT.md §16/§18, introducing the Google Directions
// API (or any paid routing service) needs its own dedicated, cost-approved
// phase. Everything below is an honest *estimate* derived from each
// destination's real, sourced coordinates (haversineKm — great-circle
// distance), never presented as a measured road route.
import { haversineKm } from './domain.js';

// A road route is longer than the straight-line distance between two
// points — more so in mountainous terrain, where roads follow valleys and
// switchbacks rather than a direct line. 1.4 is a commonly-used general
// circuity estimate for mountainous/winding terrain (not a measured,
// Pakistan-specific figure, and not sourced from any of this project's
// research passes) — always surfaced as an adjustable estimate, never a
// verified distance.
export const DEFAULT_TERRAIN_FACTOR = 1.4;

// Per-mode defaults are typical, commonly-cited figures for *adjustment*,
// not measured or sourced data — every one of them is user-editable in
// the UI, and the UI labels them as such. `flight` has no road-distance
// equivalent at all; estimateTransportLegs/estimateTripTransport below
// handle that mode by reporting it unsupported, never by guessing.
export const TRANSPORT_MODES = [
  { id: 'car', label: 'Car / sedan', defaultAvgSpeedKmh: 40, defaultConsumptionLPer100Km: 9, supportsRoadEstimate: true },
  { id: 'jeep', label: 'Jeep / 4x4', defaultAvgSpeedKmh: 30, defaultConsumptionLPer100Km: 13, supportsRoadEstimate: true },
  { id: 'van', label: 'Van / minibus', defaultAvgSpeedKmh: 35, defaultConsumptionLPer100Km: 11, supportsRoadEstimate: true },
  { id: 'bus', label: 'Bus / coach', defaultAvgSpeedKmh: 40, defaultConsumptionLPer100Km: 20, supportsRoadEstimate: true },
  { id: 'flight', label: 'Flight', defaultAvgSpeedKmh: null, defaultConsumptionLPer100Km: null, supportsRoadEstimate: false },
];

export const getTransportMode = (id) => TRANSPORT_MODES.find((m) => m.id === id) || TRANSPORT_MODES[0];

export function estimateRoadDistanceKm(straightLineKm, terrainFactor = DEFAULT_TERRAIN_FACTOR) {
  return straightLineKm * Math.max(1, terrainFactor);
}

export function estimateTravelTimeHours(roadDistanceKm, avgSpeedKmh) {
  if (!Number.isFinite(avgSpeedKmh) || avgSpeedKmh <= 0) return null;
  return roadDistanceKm / avgSpeedKmh;
}

export function estimateFuelCost(roadDistanceKm, consumptionLPer100Km, fuelPricePerLitre) {
  if (!Number.isFinite(consumptionLPer100Km) || consumptionLPer100Km <= 0) return null;
  if (!Number.isFinite(fuelPricePerLitre) || fuelPricePerLitre <= 0) return null;
  return (roadDistanceKm / 100) * consumptionLPer100Km * fuelPricePerLitre;
}

// `points` is an ordered list of stops, each either `{ id, label, lat, lng }`
// or `null`/missing coordinates for a stop this project has no sourced
// location for. A leg between two valid points gets a real estimate; a leg
// touching a missing point is flagged `unavailable: true` and excluded from
// totals — never silently treated as a zero-distance or skipped leg.
export function estimateRouteLegs(points, { terrainFactor = DEFAULT_TERRAIN_FACTOR } = {}) {
  const legs = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const from = points[i];
    const to = points[i + 1];
    const hasCoords = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);
    if (!hasCoords(from) || !hasCoords(to)) {
      legs.push({ from, to, unavailable: true });
      continue;
    }
    const straightLineKm = haversineKm(from, to);
    const roadDistanceKm = estimateRoadDistanceKm(straightLineKm, terrainFactor);
    legs.push({ from, to, straightLineKm, roadDistanceKm, unavailable: false });
  }
  return legs;
}

// The one function the UI actually calls — takes an ordered point list for
// one itinerary plus the traveller's own mode/price/consumption choices,
// and returns a full breakdown. Never throws on missing data or an
// unsupported mode; always returns a usable (possibly partial) result.
export function estimateTripTransport(points, options = {}) {
  const modeConfig = getTransportMode(options.mode);
  if (!modeConfig.supportsRoadEstimate) {
    return {
      supported: false,
      mode: modeConfig.id,
      legs: [],
      totalStraightLineKm: 0,
      totalRoadDistanceKm: 0,
      totalTimeHours: null,
      totalFuelCost: null,
      hasUnavailableLegs: false,
    };
  }

  const terrainFactor = options.terrainFactor ?? DEFAULT_TERRAIN_FACTOR;
  const avgSpeedKmh = options.avgSpeedKmh ?? modeConfig.defaultAvgSpeedKmh;
  const consumptionLPer100Km = options.consumptionLPer100Km ?? modeConfig.defaultConsumptionLPer100Km;
  const fuelPricePerLitre = options.fuelPricePerLitre;

  const legs = estimateRouteLegs(points, { terrainFactor });
  const validLegs = legs.filter((l) => !l.unavailable);
  const totalStraightLineKm = validLegs.reduce((sum, l) => sum + l.straightLineKm, 0);
  const totalRoadDistanceKm = validLegs.reduce((sum, l) => sum + l.roadDistanceKm, 0);
  const totalTimeHours = estimateTravelTimeHours(totalRoadDistanceKm, avgSpeedKmh);
  const totalFuelCost = estimateFuelCost(totalRoadDistanceKm, consumptionLPer100Km, fuelPricePerLitre);

  return {
    supported: true,
    mode: modeConfig.id,
    legs,
    totalStraightLineKm,
    totalRoadDistanceKm,
    totalTimeHours,
    totalFuelCost,
    hasUnavailableLegs: legs.some((l) => l.unavailable),
  };
}
