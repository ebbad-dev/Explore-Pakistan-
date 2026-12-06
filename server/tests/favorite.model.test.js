import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Favorite } from '../src/modules/favorites/favorite.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';

async function makeDestination(overrides = {}) {
  return Destination.create({
    slug: 'skardu', name: 'Skardu', region: 'gilgit-baltistan',
    coordinates: { lat: 35.3, lng: 75.6 },
    categories: ['lakes'], estimatedDuration: { minDays: 2, maxDays: 3 },
    ...overrides,
  });
}

describe('Favorite model', () => {
  const userId = new mongoose.Types.ObjectId();
  let destination;

  beforeAll(async () => { await startTestDb(); await Favorite.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); destination = await makeDestination(); });

  it('creates a favourite with the required fields', async () => {
    const fav = await Favorite.create({ userId, destinationId: destination._id, destinationSlug: destination.slug });
    expect(fav.destinationSlug).toBe('skardu');
    expect(fav.createdAt).toBeInstanceOf(Date);
  });

  it('requires userId, destinationId and destinationSlug', async () => {
    await expect(Favorite.create({ destinationId: destination._id, destinationSlug: 'skardu' })).rejects.toThrow();
    await expect(Favorite.create({ userId, destinationSlug: 'skardu' })).rejects.toThrow();
    await expect(Favorite.create({ userId, destinationId: destination._id })).rejects.toThrow();
  });

  it('enforces a real unique index on (userId, destinationId), not just an application check', async () => {
    await Favorite.create({ userId, destinationId: destination._id, destinationSlug: destination.slug });
    await expect(Favorite.create({ userId, destinationId: destination._id, destinationSlug: destination.slug })).rejects.toMatchObject({ code: 11000 });
  });

  it('allows the same destination to be favourited by two different users', async () => {
    const otherUserId = new mongoose.Types.ObjectId();
    await Favorite.create({ userId, destinationId: destination._id, destinationSlug: destination.slug });
    await expect(Favorite.create({ userId: otherUserId, destinationId: destination._id, destinationSlug: destination.slug })).resolves.toBeTruthy();
  });

  it('allows the same user to favourite two different destinations', async () => {
    const other = await makeDestination({ slug: 'hunza', name: 'Hunza' });
    await Favorite.create({ userId, destinationId: destination._id, destinationSlug: destination.slug });
    await expect(Favorite.create({ userId, destinationId: other._id, destinationSlug: other.slug })).resolves.toBeTruthy();
  });
});
