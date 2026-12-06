import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Story } from '../src/modules/stories/story.model.js';

describe('Story model', () => {
  beforeAll(async () => { await startTestDb(); await Story.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('applies defaults', async () => {
    const story = await Story.create({ slug: 'a-story', title: 'A story', category: 'heritage' });
    expect(story.destinationSlugs).toEqual([]);
    expect(story.sections).toEqual([]);
    expect(story.isPublished).toBe(true);
    expect(story.featured).toBe(false);
    expect(story.authorName).toBe('Explore Pakistan Editorial');
  });

  it('requires slug, title, and a valid category', async () => {
    await expect(Story.create({ title: 'No slug', category: 'heritage' })).rejects.toThrow();
    await expect(Story.create({ slug: 'no-title', category: 'heritage' })).rejects.toThrow();
    await expect(Story.create({ slug: 'bad-category', title: 'X', category: 'not-a-real-category' })).rejects.toThrow();
  });

  it('enforces a unique slug', async () => {
    await Story.create({ slug: 'dup', title: 'First', category: 'heritage' });
    await expect(Story.create({ slug: 'dup', title: 'Second', category: 'food' })).rejects.toThrow();
  });

  it('stores sections in order', async () => {
    const story = await Story.create({
      slug: 'sectioned',
      title: 'Sectioned',
      category: 'food',
      sections: [{ heading: 'One', body: 'first' }, { heading: 'Two', body: 'second' }],
    });
    expect(story.sections.map((s) => s.heading)).toEqual(['One', 'Two']);
  });
});
