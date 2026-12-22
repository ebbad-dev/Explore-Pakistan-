import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Story } from '../src/modules/stories/story.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { migrateStories } from '../src/scripts/migrateStories.js';

function destinationFixture(overrides = {}) {
  return Destination.create({
    slug: 'hunza', name: 'Hunza', region: 'gilgit-baltistan',
    coordinates: { lat: 36.3, lng: 74.6 }, categories: ['mountains'],
    estimatedDuration: { minDays: 2, maxDays: 4 },
    images: [{ url: '/images/hunza/01.webp', alt: 'Karakoram highway winding through Hunza', order: 0 }],
    ...overrides,
  });
}

function storyFixture(overrides = {}) {
  return {
    id: 'karakoram-highway-slowly',
    title: 'The Karakoram Highway, slowly',
    category: 'road-trips',
    destinationIds: ['hunza'],
    dek: 'A test dek.',
    sections: [{ heading: 'One', body: 'Body text.' }],
    pullQuote: 'A quote.',
    ...overrides,
  };
}

describe('migrateStories', () => {
  beforeAll(async () => { await startTestDb(); await Story.init(); await Destination.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('inserts a new story and resolves a real cover image from the referenced destination', async () => {
    await destinationFixture();
    const result = await migrateStories({ STORIES: [storyFixture()] });
    expect(result.inserted).toBe(1);
    expect(result.updated).toBe(0);
    expect(result.verification).toEqual([{ slug: 'karakoram-highway-slowly', roundTripOk: true }]);

    const stored = await Story.findOne({ slug: 'karakoram-highway-slowly' });
    expect(stored.title).toBe('The Karakoram Highway, slowly');
    expect(stored.coverImage.url).toBe('/images/hunza/01.webp'); // matches the 'karakoram'/'highway' hint
  });

  it('is idempotent — re-running reports unchanged, not updated, and does not duplicate', async () => {
    await destinationFixture();
    await migrateStories({ STORIES: [storyFixture()] });
    const second = await migrateStories({ STORIES: [storyFixture()] });

    expect(second.inserted).toBe(0);
    expect(second.updated).toBe(0);
    expect(second.unchanged).toBe(1);
    expect(await Story.countDocuments({ slug: 'karakoram-highway-slowly' })).toBe(1);
  });

  it('reports updated, not unchanged, when the source content actually changed', async () => {
    await destinationFixture();
    await migrateStories({ STORIES: [storyFixture()] });
    const changed = storyFixture({ title: 'The Karakoram Highway, slowly (revised)' });
    const result = await migrateStories({ STORIES: [changed], overwriteExisting: true });

    expect(result.updated).toBe(1);
    expect(result.unchanged).toBe(0);
    const stored = await Story.findOne({ slug: 'karakoram-highway-slowly' });
    expect(stored.title).toBe('The Karakoram Highway, slowly (revised)');
  });

  it('leaves coverImage null when the referenced destination has no images', async () => {
    await destinationFixture({ slug: 'bare', images: [] });
    const result = await migrateStories({ STORIES: [storyFixture({ id: 'bare-story', destinationIds: ['bare'] })] });
    expect(result.inserted).toBe(1);
    const stored = await Story.findOne({ slug: 'bare-story' });
    expect(stored.coverImage.url).toBeNull();
  });
  it('preserves administrator edits, feature flags and unpublished status on normal re-seeding', async () => {
    await destinationFixture();
    await migrateStories({ STORIES: [storyFixture()] });
    await Story.updateOne({ slug: storyFixture().id }, { $set: { title: 'Admin edit', isPublished: false, featured: true } });
    const report = await migrateStories({ STORIES: [storyFixture()] });
    expect(report.preserved).toBe(1);
    expect(await Story.findOne({ slug: storyFixture().id }).lean()).toMatchObject({ title: 'Admin edit', isPublished: false, featured: true });
  });
});
