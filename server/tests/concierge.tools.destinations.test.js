import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { searchDestinations, getDestinationDetails } from '../src/modules/concierge/tools/destinationTools.js';

function destinationFixture(overrides = {}) {
  return Destination.create({
    slug: 'hunza-valley', name: 'Hunza Valley', region: 'gilgit-baltistan',
    coordinates: { lat: 36.3, lng: 74.6 }, categories: ['mountains', 'valleys'],
    estimatedDuration: { minDays: 3, maxDays: 5 }, tagline: 'Peaks and peace.',
    highlights: ['Attabad Lake', 'Baltit Fort', 'Eagle\'s Nest viewpoint'],
    culture: 'Burusho heritage.', food: 'Apricot everything.',
    practicalInformation: ['Pack warm layers.'],
    ...overrides,
  });
}

describe('Concierge destination tools', () => {
  beforeAll(async () => { await startTestDb(); await Destination.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('search_destinations', () => {
    it('finds real published destinations matching a text query', async () => {
      await destinationFixture();
      const result = await searchDestinations({ query: 'Hunza', limit: 5 });
      expect(result.items).toHaveLength(1);
      expect(result.items[0].slug).toBe('hunza-valley');
      expect(result.items[0].name).toBe('Hunza Valley');
    });

    it('returns only the selected public fields', async () => {
      await destinationFixture();
      const result = await searchDestinations({ query: 'Hunza', limit: 5 });
      const item = result.items[0];
      expect(Object.keys(item).sort()).toEqual(['categories', 'highlights', 'name', 'region', 'slug', 'tagline'].sort());
      expect(item.highlights.length).toBeLessThanOrEqual(3);
    });

    it('excludes unpublished destinations', async () => {
      await destinationFixture({ isPublished: false });
      const result = await searchDestinations({ query: 'Hunza', limit: 5 });
      expect(result.items).toHaveLength(0);
    });

    it('filters by region', async () => {
      await destinationFixture({ slug: 'hunza-valley', region: 'gilgit-baltistan' });
      await destinationFixture({ slug: 'lahore-city', name: 'Lahore', region: 'punjab' });
      const result = await searchDestinations({ region: 'punjab', limit: 5 });
      expect(result.items).toHaveLength(1);
      expect(result.items[0].slug).toBe('lahore-city');
    });

    it('returns a truthful empty result when nothing matches', async () => {
      const result = await searchDestinations({ query: 'nonexistent place entirely', limit: 5 });
      expect(result.items).toEqual([]);
      expect(result.count).toBe(0);
    });

    it('enforces the result limit', async () => {
      for (let i = 0; i < 8; i += 1) {
        await destinationFixture({ slug: `dest-${i}`, name: `Destination ${i}` });
      }
      const result = await searchDestinations({ limit: 3 });
      expect(result.items).toHaveLength(3);
    });

    it('treats query text as a literal search term, not a regex or query operator', async () => {
      await destinationFixture();
      // A string that would be a dangerous/invalid regex or Mongo operator
      // if ever misused as one — must simply not match anything, never
      // throw and never alter the query's meaning.
      const result = await searchDestinations({ query: '$where: 1==1', limit: 5 });
      expect(result.items).toEqual([]);
    });

    it('never returns internal administrative fields', async () => {
      const dest = await destinationFixture();
      const result = await searchDestinations({ query: 'Hunza', limit: 5 });
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain('isPublished');
      expect(serialized).not.toContain('featured');
      expect(serialized).not.toContain(dest._id.toString());
    });
  });

  describe('get_destination_details', () => {
    it('resolves a published destination by slug with full public fields', async () => {
      await destinationFixture();
      const result = await getDestinationDetails({ slug: 'hunza-valley' });
      expect(result.found).toBe(true);
      expect(result.destination.name).toBe('Hunza Valley');
      expect(result.destination.culture).toBe('Burusho heritage.');
      expect(result.destination.highlights).toHaveLength(3);
    });

    it('returns found: false for an unpublished destination, not its data', async () => {
      await destinationFixture({ isPublished: false });
      const result = await getDestinationDetails({ slug: 'hunza-valley' });
      expect(result.found).toBe(false);
      expect(result.destination).toBeUndefined();
    });

    it('returns found: false for a nonexistent slug', async () => {
      const result = await getDestinationDetails({ slug: 'does-not-exist' });
      expect(result.found).toBe(false);
    });

    it('never exposes internal administrative fields', async () => {
      await destinationFixture();
      const result = await getDestinationDetails({ slug: 'hunza-valley' });
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain('isPublished');
      expect(serialized).not.toContain('featured');
    });
  });
});
