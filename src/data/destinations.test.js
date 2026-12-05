import { describe, it, expect } from 'vitest';
import { DESTINATIONS } from './destinations.js';
import { REGIONS, CATEGORIES, SEASONS, BUDGETS, STYLES, COMPANIONS, DIFFICULTIES } from './taxonomy.js';

const regionIds = new Set(REGIONS.map((r) => r.id));
const categoryIds = new Set(CATEGORIES.map((c) => c.id));
const seasonIds = new Set(SEASONS.map((s) => s.id));
const budgetIds = new Set(BUDGETS.map((b) => b.id));
const styleIds = new Set(STYLES.map((s) => s.id));
const companionIds = new Set(COMPANIONS.map((c) => c.id));
const difficultyIds = new Set(DIFFICULTIES.map((d) => d.id));

describe('DESTINATIONS dataset', () => {
  it('has exactly 16 destinations (corrected count — see docs/PROJECT_AUDIT.md)', () => {
    expect(DESTINATIONS).toHaveLength(16);
  });

  it('has unique ids', () => {
    const ids = DESTINATIONS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every destination has the required fields with the expected shape', () => {
    DESTINATIONS.forEach((d) => {
      expect(typeof d.id).toBe('string');
      expect(typeof d.name).toBe('string');
      expect(typeof d.coords?.lat).toBe('number');
      expect(typeof d.coords?.lng).toBe('number');
      expect(Array.isArray(d.categories)).toBe(true);
      expect(d.categories.length).toBeGreaterThan(0);
      expect(Array.isArray(d.seasons)).toBe(true);
      expect(Array.isArray(d.durationDays)).toBe(true);
      expect(d.durationDays).toHaveLength(2);
      expect(d.durationDays[0]).toBeLessThanOrEqual(d.durationDays[1]);
      expect(Array.isArray(d.overview)).toBe(true);
      expect(d.overview.length).toBeGreaterThan(0);
      expect(Array.isArray(d.highlights)).toBe(true);
      expect(Array.isArray(d.relatedIds)).toBe(true);
    });
  });

  it('every destination.region is a known region id', () => {
    DESTINATIONS.forEach((d) => expect(regionIds.has(d.region)).toBe(true));
  });

  it('every destination.categories entry is a known category id', () => {
    DESTINATIONS.forEach((d) => d.categories.forEach((c) => expect(categoryIds.has(c)).toBe(true)));
  });

  it('every destination.seasons entry is a known season id', () => {
    DESTINATIONS.forEach((d) => d.seasons.forEach((s) => expect(seasonIds.has(s)).toBe(true)));
  });

  it('every destination.budget, styles, companions and difficulty reference known ids', () => {
    DESTINATIONS.forEach((d) => {
      expect(budgetIds.has(d.budget)).toBe(true);
      d.styles.forEach((s) => expect(styleIds.has(s)).toBe(true));
      d.companions.forEach((c) => expect(companionIds.has(c)).toBe(true));
      expect(difficultyIds.has(d.difficulty)).toBe(true);
    });
  });

  it('every relatedIds entry points at another real destination id', () => {
    const allIds = new Set(DESTINATIONS.map((d) => d.id));
    DESTINATIONS.forEach((d) => {
      d.relatedIds.forEach((rid) => expect(allIds.has(rid)).toBe(true));
    });
  });

  it('coordinates fall within Pakistan\'s approximate bounding box', () => {
    DESTINATIONS.forEach((d) => {
      expect(d.coords.lat).toBeGreaterThan(23);
      expect(d.coords.lat).toBeLessThan(38);
      expect(d.coords.lng).toBeGreaterThan(60);
      expect(d.coords.lng).toBeLessThan(78);
    });
  });

  it('includes known baseline destinations by id (spot check, not exhaustive)', () => {
    const ids = new Set(DESTINATIONS.map((d) => d.id));
    ['hunza', 'skardu'].forEach((id) => expect(ids.has(id)).toBe(true));
  });
});
