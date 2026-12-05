import { describe, it, expect } from 'vitest';
import {
  REGIONS, CATEGORIES, SEASONS, BUDGETS, STYLES, COMPANIONS, DIFFICULTIES, DURATIONS, CITIES,
} from './taxonomy.js';

// Structural integrity tests: these enums are referenced by id throughout the
// app (filters, quiz, concierge, destinations). A duplicate or missing id
// would silently break lookups elsewhere, so pin the invariants down here.

const allLists = { REGIONS, CATEGORIES, SEASONS, BUDGETS, STYLES, COMPANIONS, DIFFICULTIES, DURATIONS, CITIES };

describe('taxonomy enums', () => {
  for (const [name, list] of Object.entries(allLists)) {
    it(`${name} is a non-empty array with unique string ids`, () => {
      expect(Array.isArray(list)).toBe(true);
      expect(list.length).toBeGreaterThan(0);
      const ids = list.map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
      ids.forEach((id) => expect(typeof id).toBe('string'));
    });
  }

  it('REGIONS has exactly the 7 known Pakistan regions', () => {
    expect(REGIONS).toHaveLength(7);
    expect(REGIONS.map((r) => r.id)).toEqual([
      'gilgit-baltistan', 'khyber-pakhtunkhwa', 'punjab', 'sindh', 'balochistan', 'ajk', 'islamabad',
    ]);
  });

  it('CITIES carry valid latitude/longitude pairs', () => {
    CITIES.forEach((c) => {
      expect(typeof c.lat).toBe('number');
      expect(typeof c.lng).toBe('number');
      expect(c.lat).toBeGreaterThan(-90);
      expect(c.lat).toBeLessThan(90);
    });
  });

  it('CATEGORIES each have an icon component', () => {
    CATEGORIES.forEach((c) => expect(c.icon).toBeTruthy());
  });
});
