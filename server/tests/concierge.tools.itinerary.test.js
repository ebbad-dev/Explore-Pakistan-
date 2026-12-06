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

function allStopSlugs(itinerary) {
  return itinerary.days.flatMap((d) => d.stops.map((s) => s.destinationSlug));
}

describe('build_itinerary tool', () => {
  beforeAll(async () => { await startTestDb(); await Destination.init(); await Trip.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('builds a valid, schema-conformant itinerary using real, published destination data', async () => {
    await destinationFixture();
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 3 });
    expect(result.built).toBe(true);
    expect(result.itinerary.durationDays).toBe(3);
    expect(result.itinerary.days).toHaveLength(3);
    expect(allStopSlugs(result.itinerary).every((s) => s === 'hunza-valley')).toBe(true);
    expect(result.itinerary.days[0].notes).toContain('Hunza Valley');
    // dayNumber is a contiguous 1..N sequence — also re-verified by the
    // schema's own .refine()s inside validateItineraryResult().
    expect(result.itinerary.days.map((d) => d.dayNumber)).toEqual([1, 2, 3]);
  });

  it('respects the requested duration across multiple destinations', async () => {
    await destinationFixture({ slug: 'hunza-valley', name: 'Hunza Valley' });
    await destinationFixture({ slug: 'skardu', name: 'Skardu', coordinates: { lat: 35.3, lng: 75.6 } });
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley', 'skardu'], days: 4 });
    expect(result.itinerary.days).toHaveLength(4);
    const slugs = allStopSlugs(result.itinerary);
    expect(slugs.filter((s) => s === 'hunza-valley').length).toBeGreaterThan(0);
    expect(slugs.filter((s) => s === 'skardu').length).toBeGreaterThan(0);
  });

  it('rejects/drops a destination slug that does not resolve, reporting it explicitly', async () => {
    await destinationFixture();
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley', 'does-not-exist'], days: 3 });
    expect(result.built).toBe(true);
    expect(result.unresolvedSlugs).toEqual(['does-not-exist']);
    expect(allStopSlugs(result.itinerary).every((s) => s === 'hunza-valley')).toBe(true);
    expect(result.itinerary.destinationSlugs).toEqual(['hunza-valley']);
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

  it('preserves the requested destination order in destinationSlugs', async () => {
    await destinationFixture({ slug: 'z-last', name: 'Z Last' });
    await destinationFixture({ slug: 'a-first', name: 'A First' });
    const result = await buildItinerary({ destinationSlugs: ['z-last', 'a-first'], days: 2 });
    expect(result.itinerary.destinationSlugs).toEqual(['z-last', 'a-first']);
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

  it('carries a stated budget target through as an unverified estimate, never a confirmed total', async () => {
    await destinationFixture();
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 2, budgetAmount: 50000 });
    expect(result.itinerary.budget).toEqual({
      amount: 50000,
      currency: 'PKR',
      isEstimate: true,
      assumptions: [expect.stringContaining('not a calculated or confirmed total')],
    });
  });

  it('omits the budget block entirely when no budget was mentioned', async () => {
    await destinationFixture();
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 2 });
    expect(result.itinerary.budget).toBeNull();
  });

  it('defaults travelerCount to 2 when not specified, and respects it when given', async () => {
    await destinationFixture();
    const withoutCount = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 2 });
    expect(withoutCount.itinerary.travelerCount).toBe(2);
    const withCount = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 2, travelerCount: 5 });
    expect(withCount.itinerary.travelerCount).toBe(5);
  });

  it('inserts an honestly-labeled travel day, never a fabricated distance/duration, for a far destination from a known origin', async () => {
    // Hunza Valley (36.3, 74.6) is far (>250km straight-line) from Karachi.
    await destinationFixture({ slug: 'hunza-valley', coordinates: { lat: 36.3, lng: 74.6 } });
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 4, origin: 'Karachi' });
    expect(result.itinerary.travelNotice).toMatch(/straight-line distance/i);
    const travelDay = result.itinerary.days[0];
    expect(travelDay.notes).toMatch(/travel from karachi/i);
    expect(travelDay.notes).not.toMatch(/\d+\s*km/i);
    expect(travelDay.notes).not.toMatch(/\d+\s*(hour|hr|minute)/i);
    // The travel day still counts toward the requested total duration.
    expect(result.itinerary.days).toHaveLength(4);
  });

  it('does not insert a travel day for a destination close to a known origin', async () => {
    // Islamabad itself is not far from Islamabad.
    await destinationFixture({ slug: 'hunza-valley', coordinates: { lat: 33.7, lng: 73.1 } });
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 3, origin: 'Islamabad' });
    expect(result.itinerary.travelNotice).toBeNull();
    expect(allStopSlugs(result.itinerary).every((s) => s === 'hunza-valley')).toBe(true);
  });

  it('flags an unrecognized origin city honestly instead of guessing its distance', async () => {
    await destinationFixture();
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 2, origin: 'Gwadar' });
    expect(result.itinerary.travelNotice).toMatch(/Gwadar/);
    expect(result.itinerary.travelNotice).toMatch(/not been calculated/i);
  });

  it('filters out an excluded activity term from the day notes, falling back safely if all highlights are excluded', async () => {
    await destinationFixture({ highlights: ['Attabad Lake hiking', 'Baltit Fort tour'] });
    const result = await buildItinerary({
      destinationSlugs: ['hunza-valley'], days: 2, excludeActivities: ['hiking', 'tour'],
    });
    expect(result.built).toBe(true);
    // Falls back to the destination's own tagline rather than leaving the
    // day with no content.
    expect(result.itinerary.days.some((d) => d.notes.includes('Peaks and peace'))).toBe(true);
  });

  it('every stop id and day id is server-generated, never model-supplied', async () => {
    await destinationFixture();
    const result = await buildItinerary({ destinationSlugs: ['hunza-valley'], days: 2 });
    for (const day of result.itinerary.days) {
      expect(day.id).toMatch(/^day_/);
      for (const stop of day.stops) {
        expect(stop.id).toMatch(/^stop_/);
      }
    }
  });
});
