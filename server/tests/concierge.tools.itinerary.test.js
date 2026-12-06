import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { Trip } from '../src/modules/trips/trip.model.js';
import { buildItinerary } from '../src/modules/concierge/tools/itineraryTool.js';

function destinationFixture(overrides = {}) {
  return Destination.create({
    slug: 'hunza-valley', name: 'Hunza Valley', region: 'gilgit-baltistan',
    coordinates: { lat: 36.3, lng: 74.6 }, categories: ['mountains'],
    estimatedDuration: { minDays: 3, maxDays: 5 }, tagline: 'Peaks and peace.',
    highlights: ['Attabad Lake', 'Baltit Fort'],
    ...overrides,
  });
}

describe('build_itinerary tool', () => {
  beforeAll(async () => { await startTestDb(); await Destination.init(); await Trip.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('builds a valid itinerary using real, published destination data', async () => {
    await destinationFixture();
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 3 });
    expect(result.built).toBe(true);
    expect(result.days).toHaveLength(3);
    expect(result.days.every((d) => d.destinationSlug === 'hunza-valley')).toBe(true);
    expect(result.days[0].title).toContain('Hunza Valley');
  });

  it('respects the requested duration across multiple destinations', async () => {
    await destinationFixture({ slug: 'hunza-valley', name: 'Hunza Valley' });
    await destinationFixture({ slug: 'skardu', name: 'Skardu' });
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley', 'skardu'], days: 4 });
    expect(result.days).toHaveLength(4);
    const slugs = result.days.map((d) => d.destinationSlug);
    expect(slugs.filter((s) => s === 'hunza-valley').length).toBeGreaterThan(0);
    expect(slugs.filter((s) => s === 'skardu').length).toBeGreaterThan(0);
  });

  it('rejects/drops a destination slug that does not resolve, reporting it explicitly', async () => {
    await destinationFixture();
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley', 'does-not-exist'], days: 3 });
    expect(result.built).toBe(true);
    expect(result.unresolvedSlugs).toEqual(['does-not-exist']);
    expect(result.days.every((d) => d.destinationSlug === 'hunza-valley')).toBe(true);
  });

  it('uses only published destinations — an unpublished one is treated as unresolved', async () => {
    await destinationFixture({ isPublished: false });
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 3 });
    expect(result.built).toBe(false);
    expect(result.unresolvedSlugs).toEqual(['hunza-valley']);
  });

  it('handles every requested destination being invalid', async () => {
    const result = await buildItinerary({ destinationSlugs: ['nope-one', 'nope-two'], days: 3 });
    expect(result.built).toBe(false);
    expect(result.message).toMatch(/could be found/i);
  });

  it('preserves the requested destination order when distributing days', async () => {
    await destinationFixture({ slug: 'z-last', name: 'Z Last' });
    await destinationFixture({ slug: 'a-first', name: 'A First' });
    const result = await buildItinerary({ destinationSlugs: ['z-last', 'a-first'], days: 2 });
    expect(result.days[0].destinationSlug).toBe('z-last');
    expect(result.days[1].destinationSlug).toBe('a-first');
  });

  it('returns a proposal shape with no write-operation side effects', async () => {
    await destinationFixture();
    const before = await Trip.countDocuments({});
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 2 });
    expect(result.built).toBe(true);
    expect(await Trip.countDocuments({})).toBe(before);
  });

  it('includes an explicit "unsaved proposal" note', async () => {
    await destinationFixture();
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 2 });
    expect(result.note).toMatch(/unsaved proposal/i);
  });
});
