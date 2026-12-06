import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Package } from '../src/modules/packages/package.model.js';
import { searchPackages, getPackageDetails } from '../src/modules/concierge/tools/packageTools.js';

function packageFixture(overrides = {}) {
  return Package.create({
    slug: 'hunza-trek', title: 'Hunza Valley Trek', destinationSlugs: ['hunza-valley'],
    operator: { name: 'Real Operator', sourceUrl: 'https://real-operator.example.com' },
    priceVerifiedAt: new Date('2026-01-01'), priceAmount: 75000, currency: 'PKR',
    priceBasis: 'per-person', priceQualifier: 'starting-from',
    durationLabel: '6 days', duration: { minDays: 5, maxDays: 6 },
    inclusions: ['Guide', 'Transport'], exclusions: ['Meals'],
    ...overrides,
  });
}

describe('Concierge package tools', () => {
  beforeAll(async () => { await startTestDb(); await Package.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('search_packages', () => {
    it('searches published packages only', async () => {
      await packageFixture();
      await packageFixture({ slug: 'unpublished-pkg', title: 'Unpublished', isPublished: false });
      const result = await searchPackages({ limit: 5 });
      expect(result.items).toHaveLength(1);
      expect(result.items[0].slug).toBe('hunza-trek');
    });

    it('filters by destination slug', async () => {
      await packageFixture();
      await packageFixture({ slug: 'lahore-tour', title: 'Lahore Tour', destinationSlugs: ['lahore-city'] });
      const result = await searchPackages({ destinationSlug: 'hunza-valley', limit: 5 });
      expect(result.items).toHaveLength(1);
      expect(result.items[0].slug).toBe('hunza-trek');
    });

    it('matches a free-text title query', async () => {
      await packageFixture();
      const result = await searchPackages({ query: 'Hunza', limit: 5 });
      expect(result.items).toHaveLength(1);
    });

    it('returns real stored prices with their basis and qualifier preserved', async () => {
      await packageFixture({ priceAmount: 123456, priceBasis: 'per-group', priceQualifier: 'fixed-published-rate' });
      const result = await searchPackages({ limit: 5 });
      expect(result.items[0].priceAmount).toBe(123456);
      expect(result.items[0].priceBasis).toBe('per-group');
      expect(result.items[0].priceQualifier).toBe('fixed-published-rate');
    });

    it('escapes regex special characters in the query so a crafted pattern cannot alter matching', async () => {
      await packageFixture();
      // A classic ReDoS/regex-injection probe — must be treated as a
      // literal string with no match, never evaluated as a pattern.
      const result = await searchPackages({ query: '(a+)+$', limit: 5 });
      expect(result.items).toEqual([]);
    });

    it('handles no matches truthfully', async () => {
      const result = await searchPackages({ query: 'nothing matches this', limit: 5 });
      expect(result.items).toEqual([]);
      expect(result.count).toBe(0);
    });

    it('enforces the result limit', async () => {
      for (let i = 0; i < 8; i += 1) {
        await packageFixture({ slug: `pkg-${i}`, title: `Package ${i}` });
      }
      const result = await searchPackages({ limit: 3 });
      expect(result.items).toHaveLength(3);
    });

    it('never exposes admin-only operator source details beyond what is already public', async () => {
      await packageFixture();
      const result = await searchPackages({ limit: 5 });
      expect(result.items[0].operator).toBeUndefined();
    });
  });

  describe('get_package_details', () => {
    it('retrieves the correct package with its real price, basis, and qualifier', async () => {
      await packageFixture({ priceAmount: 75000, priceBasis: 'per-person', priceQualifier: 'starting-from' });
      const result = await getPackageDetails({ slug: 'hunza-trek' });
      expect(result.found).toBe(true);
      expect(result.package.priceAmount).toBe(75000);
      expect(result.package.priceBasis).toBe('per-person');
      expect(result.package.priceQualifier).toBe('starting-from');
    });

    it('includes bookingMode so the model is explicitly grounded that booking is inquiry-only', async () => {
      await packageFixture();
      const result = await getPackageDetails({ slug: 'hunza-trek' });
      expect(result.package.bookingMode).toBe('inquiry-only');
    });

    it('handles an unpublished package safely (not found, not its data)', async () => {
      await packageFixture({ isPublished: false });
      const result = await getPackageDetails({ slug: 'hunza-trek' });
      expect(result.found).toBe(false);
      expect(result.package).toBeUndefined();
    });

    it('handles a nonexistent slug', async () => {
      const result = await getPackageDetails({ slug: 'does-not-exist' });
      expect(result.found).toBe(false);
    });

    it('never fabricates a missing price — the schema guarantees one, and the real stored value is always returned', async () => {
      await packageFixture({ priceAmount: 0 });
      const result = await getPackageDetails({ slug: 'hunza-trek' });
      // A real stored 0 is returned faithfully, never coerced to a
      // different "missing" representation.
      expect(result.package.priceAmount).toBe(0);
    });
  });
});
