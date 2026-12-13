import { describe, it, expect } from 'vitest';
import {
  estimateRoadDistanceKm, estimateTravelTimeHours, estimateFuelCost,
  estimateRouteLegs, estimateTripTransport, TRANSPORT_MODES, getTransportMode,
} from './transport.js';

describe('estimateRoadDistanceKm', () => {
  it('applies the terrain factor to a straight-line distance', () => {
    expect(estimateRoadDistanceKm(100, 1.4)).toBeCloseTo(140);
  });
  it('never returns less than the straight-line distance (factor floored at 1)', () => {
    expect(estimateRoadDistanceKm(100, 0.5)).toBeCloseTo(100);
  });
});

describe('estimateTravelTimeHours', () => {
  it('divides distance by speed', () => {
    expect(estimateTravelTimeHours(120, 40)).toBeCloseTo(3);
  });
  it('returns null for a zero or missing speed instead of Infinity/NaN', () => {
    expect(estimateTravelTimeHours(120, 0)).toBeNull();
    expect(estimateTravelTimeHours(120, undefined)).toBeNull();
  });
});

describe('estimateFuelCost', () => {
  it('computes litres used times price per litre', () => {
    // 200km at 10 L/100km = 20 litres; at PKR 300/litre = 6000
    expect(estimateFuelCost(200, 10, 300)).toBeCloseTo(6000);
  });
  it('returns null when fuel price is not provided — never invents a price', () => {
    expect(estimateFuelCost(200, 10, 0)).toBeNull();
    expect(estimateFuelCost(200, 10, undefined)).toBeNull();
  });
  it('returns null when consumption is not provided', () => {
    expect(estimateFuelCost(200, 0, 300)).toBeNull();
  });
});

describe('estimateRouteLegs', () => {
  const islamabad = { id: 'islamabad', label: 'Islamabad', lat: 33.6844, lng: 73.0479 };
  const hunza = { id: 'hunza', label: 'Hunza', lat: 36.3167, lng: 74.65 };

  it('produces one leg per consecutive pair with a real haversine-based estimate', () => {
    const legs = estimateRouteLegs([islamabad, hunza]);
    expect(legs).toHaveLength(1);
    expect(legs[0].unavailable).toBe(false);
    expect(legs[0].straightLineKm).toBeGreaterThan(0);
    expect(legs[0].roadDistanceKm).toBeGreaterThan(legs[0].straightLineKm);
  });

  it('flags a leg touching a point with no coordinates as unavailable, never a guessed distance', () => {
    const noCoords = { id: 'unknown', label: 'Unknown stop' };
    const legs = estimateRouteLegs([islamabad, noCoords, hunza]);
    expect(legs).toHaveLength(2);
    expect(legs[0].unavailable).toBe(true);
    expect(legs[0].straightLineKm).toBeUndefined();
    expect(legs[1].unavailable).toBe(true);
  });

  it('flags a leg touching a null point the same way', () => {
    const legs = estimateRouteLegs([islamabad, null]);
    expect(legs[0].unavailable).toBe(true);
  });

  it('returns no legs for fewer than two points', () => {
    expect(estimateRouteLegs([islamabad])).toHaveLength(0);
    expect(estimateRouteLegs([])).toHaveLength(0);
  });
});

describe('estimateTripTransport', () => {
  const islamabad = { id: 'islamabad', label: 'Islamabad', lat: 33.6844, lng: 73.0479 };
  const hunza = { id: 'hunza', label: 'Hunza', lat: 36.3167, lng: 74.65 };
  const skardu = { id: 'skardu', label: 'Skardu', lat: 35.2971, lng: 75.6333 };

  it('estimates distance, time and fuel cost for a supported mode with full data', () => {
    const result = estimateTripTransport([islamabad, hunza, skardu], {
      mode: 'car', fuelPricePerLitre: 300,
    });
    expect(result.supported).toBe(true);
    expect(result.legs).toHaveLength(2);
    expect(result.totalRoadDistanceKm).toBeGreaterThan(0);
    expect(result.totalTimeHours).toBeGreaterThan(0);
    expect(result.totalFuelCost).toBeGreaterThan(0);
    expect(result.hasUnavailableLegs).toBe(false);
  });

  it('never estimates fuel cost without a fuel price, but still reports distance/time', () => {
    const result = estimateTripTransport([islamabad, hunza], { mode: 'car' });
    expect(result.totalFuelCost).toBeNull();
    expect(result.totalRoadDistanceKm).toBeGreaterThan(0);
  });

  it('gracefully reports an unsupported mode (flight) instead of guessing a road distance', () => {
    const result = estimateTripTransport([islamabad, hunza], { mode: 'flight', fuelPricePerLitre: 300 });
    expect(result.supported).toBe(false);
    expect(result.legs).toHaveLength(0);
    expect(result.totalFuelCost).toBeNull();
  });

  it('flags hasUnavailableLegs when a stop in the chain has no coordinates', () => {
    const noCoords = { id: 'unknown', label: 'Unknown stop' };
    const result = estimateTripTransport([islamabad, noCoords, hunza], { mode: 'car', fuelPricePerLitre: 300 });
    expect(result.hasUnavailableLegs).toBe(true);
    // Both legs touch the coordinate-less stop, so neither can be
    // estimated — totals stay at zero/null rather than a guessed number.
    expect(result.legs.filter((l) => !l.unavailable)).toHaveLength(0);
    expect(result.totalRoadDistanceKm).toBe(0);
  });

  it('still estimates the legs that do have coordinates when only one stop in a longer chain lacks them', () => {
    const noCoords = { id: 'unknown', label: 'Unknown stop' };
    const result = estimateTripTransport([islamabad, hunza, noCoords, skardu], { mode: 'car', fuelPricePerLitre: 300 });
    expect(result.hasUnavailableLegs).toBe(true);
    expect(result.legs.filter((l) => !l.unavailable)).toHaveLength(1);
    expect(result.totalRoadDistanceKm).toBeGreaterThan(0);
  });

  it('falls back to the mode\'s own typical consumption/speed when not overridden', () => {
    const result = estimateTripTransport([islamabad, hunza], { mode: 'jeep', fuelPricePerLitre: 300 });
    const jeep = getTransportMode('jeep');
    const car = estimateTripTransport([islamabad, hunza], { mode: 'car', fuelPricePerLitre: 300 });
    expect(jeep.defaultConsumptionLPer100Km).toBeGreaterThan(getTransportMode('car').defaultConsumptionLPer100Km);
    // A thirstier default mode costs more for the identical route/price.
    expect(result.totalFuelCost).toBeGreaterThan(car.totalFuelCost);
  });

  it('respects an explicit override over the mode default', () => {
    const defaultResult = estimateTripTransport([islamabad, hunza], { mode: 'car', fuelPricePerLitre: 300 });
    const overridden = estimateTripTransport([islamabad, hunza], {
      mode: 'car', fuelPricePerLitre: 300, consumptionLPer100Km: 50,
    });
    expect(overridden.totalFuelCost).toBeGreaterThan(defaultResult.totalFuelCost);
  });
});

describe('TRANSPORT_MODES', () => {
  it('marks flight as not supporting a road-distance estimate', () => {
    const flight = TRANSPORT_MODES.find((m) => m.id === 'flight');
    expect(flight.supportsRoadEstimate).toBe(false);
  });
  it('every road-capable mode has a positive default speed and consumption', () => {
    TRANSPORT_MODES.filter((m) => m.supportsRoadEstimate).forEach((m) => {
      expect(m.defaultAvgSpeedKmh).toBeGreaterThan(0);
      expect(m.defaultConsumptionLPer100Km).toBeGreaterThan(0);
    });
  });
});
