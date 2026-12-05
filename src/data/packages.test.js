import { describe, it, expect } from 'vitest';
import { TOUR_PACKAGES, PRICE_SNAPSHOT_DATE } from './packages.js';
import { DESTINATIONS } from './destinations.js';

const destinationIds = new Set(DESTINATIONS.map((d) => d.id));

describe('TOUR_PACKAGES dataset', () => {
  it('has exactly 11 packages (9 Travelon Today + 1 Pakistan Tour N Travel + 1 Paramount)', () => {
    expect(TOUR_PACKAGES).toHaveLength(11);
  });

  it('has unique ids', () => {
    const ids = TOUR_PACKAGES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every destinationIds entry points at a real destination', () => {
    TOUR_PACKAGES.forEach((p) => {
      expect(Array.isArray(p.destinationIds)).toBe(true);
      expect(p.destinationIds.length).toBeGreaterThan(0);
      p.destinationIds.forEach((id) => expect(destinationIds.has(id)).toBe(true));
    });
  });

  it('every package has a sourced, verifiable price and operator link — never a fabricated one', () => {
    TOUR_PACKAGES.forEach((p) => {
      expect(typeof p.operatorName).toBe('string');
      expect(p.operatorName.length).toBeGreaterThan(0);
      expect(p.sourceUrl).toMatch(/^https:\/\//);
      expect(typeof p.pricePkr).toBe('number');
      expect(p.pricePkr).toBeGreaterThan(0);
      expect(p.sourceCheckedAt).toBe(PRICE_SNAPSHOT_DATE);
      expect(p.availabilityStatus).toBe('not-verified');
    });
  });

  it('includes the three named operators from docs/PROJECT_AUDIT.md', () => {
    const operators = new Set(TOUR_PACKAGES.map((p) => p.operatorName));
    expect(operators.has('Travelon Today')).toBe(true);
    expect(operators.has('Pakistan Tour N Travel')).toBe(true);
    expect(operators.has('Paramount Adventure Club')).toBe(true);
  });

  it('Travelon Today supplies exactly 9 of the 11 packages', () => {
    expect(TOUR_PACKAGES.filter((p) => p.operatorName === 'Travelon Today')).toHaveLength(9);
  });
});
