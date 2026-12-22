import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchAllDestinations = vi.fn();
const fetchAllPackages = vi.fn();
const fetchAllStories = vi.fn();
vi.mock('./stories.js', () => ({ fetchAllStories: (...args) => fetchAllStories(...args) }));
vi.mock('./destinations.js', () => ({ fetchAllDestinations: (...args) => fetchAllDestinations(...args) }));
vi.mock('./packages.js', () => ({ fetchAllPackages: (...args) => fetchAllPackages(...args) }));

import { hydrateAppData } from './hydrateAppData.js';
import { DESTINATIONS } from '../../data/destinations.js';
import { TOUR_PACKAGES } from '../../data/packages.js';
import { STORIES } from '../../data/stories.js';
const originalStories = [...STORIES];

const originalDestinations = [...DESTINATIONS];
const originalPackages = [...TOUR_PACKAGES];

beforeEach(() => {
  vi.resetAllMocks();
  fetchAllStories.mockResolvedValue([{ id: 'live-story' }]);
  STORIES.splice(0, STORIES.length, ...originalStories);
  // Restore the arrays' contents between tests since hydrateAppData mutates
  // them in place and tests run against the same module-level singletons.
  DESTINATIONS.length = 0;
  DESTINATIONS.push(...originalDestinations);
  TOUR_PACKAGES.length = 0;
  TOUR_PACKAGES.push(...originalPackages);
});

describe('hydrateAppData', () => {
  it('replaces DESTINATIONS and TOUR_PACKAGES contents in place with fetched data', async () => {
    fetchAllDestinations.mockResolvedValue([{ id: 'new-place', name: 'New Place' }]);
    fetchAllPackages.mockResolvedValue([{ id: 'new-pkg', title: 'New Package' }]);

    const result = await hydrateAppData();

    expect(DESTINATIONS).toEqual([{ id: 'new-place', name: 'New Place' }]);
    expect(TOUR_PACKAGES).toEqual([{ id: 'new-pkg', title: 'New Package' }]);
    expect(result).toEqual({ destinationCount: 1, packageCount: 1, storyCount: 1 });
    expect(STORIES).toEqual([{ id: 'live-story' }]);
  });

  it('throws and leaves the arrays untouched when destinations come back empty', async () => {
    fetchAllDestinations.mockResolvedValue([]);
    fetchAllPackages.mockResolvedValue([{ id: 'new-pkg' }]);

    await expect(hydrateAppData()).rejects.toThrow();
    expect(DESTINATIONS).toEqual(originalDestinations);
  });

  it('throws and leaves the arrays untouched when packages come back empty', async () => {
    fetchAllDestinations.mockResolvedValue([{ id: 'new-place' }]);
    fetchAllPackages.mockResolvedValue([]);

    await expect(hydrateAppData()).rejects.toThrow();
    expect(TOUR_PACKAGES).toEqual(originalPackages);
  });

  it('propagates a fetch failure without touching either array', async () => {
    fetchAllDestinations.mockRejectedValue(new Error('network down'));
    fetchAllPackages.mockResolvedValue([{ id: 'new-pkg' }]);

    await expect(hydrateAppData()).rejects.toThrow('network down');
    expect(DESTINATIONS).toEqual(originalDestinations);
  });
  it('accepts zero published stories without restoring bundled content', async () => {
    fetchAllDestinations.mockResolvedValue([{ id: 'new-place' }]);
    fetchAllPackages.mockResolvedValue([{ id: 'new-pkg' }]);
    fetchAllStories.mockResolvedValue([]);
    expect((await hydrateAppData()).storyCount).toBe(0);
    expect(STORIES).toEqual([]);
  });
  it('does not partially publish when the story request fails or is aborted', async () => {
    fetchAllDestinations.mockResolvedValue([{ id: 'new-place' }]);
    fetchAllPackages.mockResolvedValue([{ id: 'new-pkg' }]);
    fetchAllStories.mockRejectedValueOnce(new Error('stories unavailable'));
    await expect(hydrateAppData()).rejects.toThrow('stories unavailable');
    expect(STORIES).toEqual(originalStories);
    expect(DESTINATIONS).toEqual(originalDestinations);
    const controller = new AbortController(); controller.abort();
    await expect(hydrateAppData({ signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(STORIES).toEqual(originalStories);
  });
});
