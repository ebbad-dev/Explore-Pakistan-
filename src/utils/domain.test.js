import { describe, it, expect } from 'vitest';
import {
  getDestination, getPackage, getPlan, packagesFor, lowestPrice,
  haversineKm, filterDestinations, sortDestinations, rankDestinations,
  calculateBudget, memberPrice, buildPackingList, buildItinerary,
  generateConciergeResponse, EMPTY_FILTERS, FILTER_KEYS, DEFAULT_BUDGET,
} from './domain.js';
import { DESTINATIONS } from '../data/destinations.js';

// Characterization tests for the extracted domain logic. These pin down
// current behavior so the Phase 1 extraction (and any later refactor) is
// verifiable rather than assumed safe.

describe('getDestination / getPackage / getPlan / packagesFor', () => {
  it('resolves a real destination by id', () => {
    expect(getDestination('hunza')?.name).toBe('Hunza Valley');
  });
  it('returns undefined for an unknown destination id', () => {
    expect(getDestination('nowhere')).toBeUndefined();
  });
  it('resolves a real package by id', () => {
    expect(getPackage('tt-hunza')?.operatorName).toBe('Travelon Today');
  });
  it('falls back to the first membership plan for an unknown plan id', () => {
    expect(getPlan('not-a-plan')).toBe(getPlan(undefined));
  });
  it('finds every package covering a given destination', () => {
    const pkgs = packagesFor('hunza');
    expect(pkgs.length).toBeGreaterThan(0);
    pkgs.forEach((p) => expect(p.destinationIds).toContain('hunza'));
  });
});

describe('lowestPrice', () => {
  it('returns the cheapest sourced package price for a destination with packages', () => {
    expect(lowestPrice('hunza')).toBe(28500);
  });
  it('returns null for a destination with no sourced package', () => {
    expect(lowestPrice('deosai')).toBeNull();
  });
});

describe('haversineKm', () => {
  it('returns ~0 for the same point', () => {
    expect(haversineKm({ lat: 33.6844, lng: 73.0479 }, { lat: 33.6844, lng: 73.0479 })).toBeCloseTo(0, 3);
  });
  it('returns a plausible distance between Islamabad and Lahore (~260-280km)', () => {
    const km = haversineKm({ lat: 33.6844, lng: 73.0479 }, { lat: 31.5204, lng: 74.3587 });
    expect(km).toBeGreaterThan(250);
    expect(km).toBeLessThan(300);
  });
});

describe('filterDestinations', () => {
  it('returns everything when filters are empty', () => {
    const result = filterDestinations(DESTINATIONS, EMPTY_FILTERS);
    expect(result.length).toBe(DESTINATIONS.length);
  });
  it('filters by region', () => {
    const result = filterDestinations(DESTINATIONS, { ...EMPTY_FILTERS, region: ['sindh'] });
    expect(result.every((d) => d.region === 'sindh')).toBe(true);
    expect(result.length).toBeGreaterThan(0);
  });
  it('filters by free-text query against name/area/tagline', () => {
    const result = filterDestinations(DESTINATIONS, { ...EMPTY_FILTERS, q: 'hunza' });
    expect(result.some((d) => d.id === 'hunza')).toBe(true);
  });
  it('filters by duration range, respecting DURATIONS bucket bounds', () => {
    const result = filterDestinations(DESTINATIONS, { ...EMPTY_FILTERS, duration: ['short'] });
    result.forEach((d) => expect(d.durationDays[0]).toBeLessThanOrEqual(2));
  });
});

describe('sortDestinations', () => {
  it('sorts by name ascending', () => {
    const sorted = sortDestinations(DESTINATIONS, 'name');
    const names = sorted.map((d) => d.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
  it('sorts by price, putting unsourced destinations last', () => {
    const sorted = sortDestinations(DESTINATIONS, 'price');
    const prices = sorted.map((d) => lowestPrice(d.id));
    const firstNullIndex = prices.findIndex((p) => p == null);
    if (firstNullIndex !== -1) {
      // every price after the first null must also be null
      prices.slice(firstNullIndex).forEach((p) => expect(p).toBeNull());
    }
  });
});

describe('rankDestinations', () => {
  it('returns a ranked list with explainable reasons for a simple answer set', () => {
    const ranked = rankDestinations({ vibe: 'mountains', season: 'summer', budget: 'mid' });
    expect(Array.isArray(ranked)).toBe(true);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0]).toHaveProperty('destination');
    expect(ranked[0]).toHaveProperty('score');
    expect(ranked[0]).toHaveProperty('reasons');
    // Sorted descending by score
    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i - 1].score).toBeGreaterThanOrEqual(ranked[i].score);
    }
  });
});

describe('calculateBudget', () => {
  it('sums the line items using DEFAULT_BUDGET-shaped input', () => {
    const result = calculateBudget({ ...DEFAULT_BUDGET, travellers: 2, days: 3, roomRate: 10000, foodPerPersonPerDay: 1000 });
    expect(result.total).toBeGreaterThan(0);
    expect(Array.isArray(result.lines)).toBe(true);
    expect(result.total).toBe(result.subtotal + result.contingency);
  });
});

describe('memberPrice', () => {
  it('applies the discount rate when the package is eligible for the plan', () => {
    const pkg = getPackage('tt-hunza'); // membershipEligibility: ['plus', 'trailblazer']
    const result = memberPrice(pkg, 'trailblazer');
    expect(result).not.toBeNull();
    expect(result.price).toBeLessThan(pkg.pricePkr);
    expect(result.base).toBe(pkg.pricePkr);
  });
  it('returns null when the package is not eligible for the plan', () => {
    const pkg = getPackage('tt-swat-kalam'); // membershipEligibility: []
    expect(memberPrice(pkg, 'trailblazer')).toBeNull();
  });
});

describe('buildPackingList', () => {
  it('includes the base items plus season-specific items', () => {
    const list = buildPackingList({ season: 'winter', activities: [], days: 3 });
    expect(list.length).toBeGreaterThan(0);
  });
});

describe('buildItinerary', () => {
  it('builds a day-by-day plan covering the requested total days', () => {
    const itinerary = buildItinerary(['hunza'], 3, 'islamabad');
    expect(Array.isArray(itinerary)).toBe(true);
    expect(itinerary.length).toBe(3);
  });
});

describe('generateConciergeResponse', () => {
  it('returns a reply object for a simple planning message', () => {
    const { reply } = generateConciergeResponse('I want a 5 day trip to the mountains in summer', {});
    expect(reply).toHaveProperty('kind');
    expect(typeof reply.text).toBe('string');
  });
});

describe('FILTER_KEYS', () => {
  it('matches the keys actually present on EMPTY_FILTERS (minus q and hidden)', () => {
    const nonFilterKeys = ['q', 'hidden'];
    const emptyFilterKeys = Object.keys(EMPTY_FILTERS).filter((k) => !nonFilterKeys.includes(k));
    expect(new Set(FILTER_KEYS)).toEqual(new Set(emptyFilterKeys));
  });
});
