import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchAllDestinations = vi.fn();
const fetchAllPackages = vi.fn();
vi.mock('./destinations.js', () => ({ fetchAllDestinations: (...args) => fetchAllDestinations(...args) }));
vi.mock('./packages.js', () => ({ fetchAllPackages: (...args) => fetchAllPackages(...args) }));

import { hydrateAppData } from './hydrateAppData.js';
import { DESTINATIONS } from '../../data/destinations.js';
import { TOUR_PACKAGES } from '../../data/packages.js';

const originalDestinations = [...DESTINATIONS];
const originalPackages = [...TOUR_PACKAGES];

beforeEach(() => {
  vi.resetAllMocks();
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
    expect(result).toEqual({ destinationCount: 1, packageCount: 1 });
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
});
