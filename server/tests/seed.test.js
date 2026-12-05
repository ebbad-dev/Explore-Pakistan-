import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { runSeed } from '../src/scripts/seed.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { Package } from '../src/modules/packages/package.model.js';

describe('seed script', () => {
  beforeAll(async () => { await startTestDb(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('migrates every destination and package from the frontend source, with zero mismatches', async () => {
    const result = await runSeed();
    expect(result.problems).toEqual([]);
    expect(result.destReport.inserted).toBe(result.sourceCounts.destinations);
    expect(result.pkgReport.inserted).toBe(result.sourceCounts.packages);

    const destCount = await Destination.countDocuments();
    const pkgCount = await Package.countDocuments();
    expect(destCount).toBe(result.sourceCounts.destinations);
    expect(pkgCount).toBe(result.sourceCounts.packages);
  });

  it('is idempotent: running twice inserts nothing new and reports every record unchanged', async () => {
    await runSeed();
    const second = await runSeed();
    expect(second.destReport.inserted).toBe(0);
    expect(second.destReport.updated).toBe(0);
    expect(second.destReport.unchanged).toBe(second.sourceCounts.destinations);
    expect(second.pkgReport.inserted).toBe(0);
    expect(second.pkgReport.updated).toBe(0);
    expect(second.pkgReport.unchanged).toBe(second.sourceCounts.packages);
    expect(second.problems).toEqual([]);
  });

  it('preserves a known destination\'s real fields exactly (spot check: Hunza)', async () => {
    await runSeed();
    const hunza = await Destination.findOne({ slug: 'hunza' }).lean();
    expect(hunza.name).toBe('Hunza Valley');
    expect(hunza.region).toBe('gilgit-baltistan');
    expect(hunza.coordinates.lat).toBeCloseTo(36.3236, 3);
    expect(hunza.coordinates.lng).toBeCloseTo(74.6633, 3);
  });

  it('preserves a known package\'s sourced price and operator link exactly (spot check: tt-hunza)', async () => {
    await runSeed();
    const pkg = await Package.findOne({ slug: 'tt-hunza' }).lean();
    expect(pkg.priceAmount).toBe(28500);
    expect(pkg.operator.name).toBe('Travelon Today');
    expect(pkg.operator.sourceUrl).toMatch(/^https:\/\/travelontoday\.com\//);
    expect(pkg.destinationSlugs).toContain('hunza');
  });
});
