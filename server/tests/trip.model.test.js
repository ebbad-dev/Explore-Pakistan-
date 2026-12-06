import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Trip } from '../src/modules/trips/trip.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';

async function makeDestination(overrides = {}) {
  return Destination.create({
    slug: 'hunza', name: 'Hunza Valley', region: 'gilgit-baltistan',
    coordinates: { lat: 36.3, lng: 74.6 },
    categories: ['mountains'], estimatedDuration: { minDays: 2, maxDays: 4 },
    ...overrides,
  });
}

describe('Trip model', () => {
  let destination;
  const userId = new mongoose.Types.ObjectId();

  beforeAll(async () => { await startTestDb(); await Trip.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); destination = await makeDestination(); });

  it('creates a trip with sensible defaults', async () => {
    const trip = await Trip.create({ userId, title: 'My Hunza trip' });
    expect(trip.status).toBe('active');
    expect(trip.groupSize).toBe(2);
    expect(trip.days).toEqual([]);
    expect(trip.costs.contingencyPct).toBe(10);
  });

  it('requires userId and title', async () => {
    await expect(Trip.create({ title: 'No owner' })).rejects.toThrow();
    const trip = new Trip({ userId });
    await trip.validate(); // title has a default, so this should NOT throw
    expect(trip.title).toBe('Untitled trip');
  });

  it('stores days/stops with the client-generated string ids, not Mongo subdocument ids', async () => {
    const trip = await Trip.create({
      userId,
      title: 'With stops',
      days: [{
        id: 'day_abc',
        notes: 'day one',
        stops: [{ id: 'stop_xyz', destinationSlug: destination.slug, destinationId: destination._id, destinationName: destination.name, note: 'arrive early' }],
      }],
    });
    expect(trip.days[0].id).toBe('day_abc');
    expect(trip.days[0].stops[0].id).toBe('stop_xyz');
    expect(trip.days[0]._id).toBeUndefined();
    expect(trip.days[0].stops[0]._id).toBeUndefined();
  });

  it('requires destinationId and destinationSlug on a stop', async () => {
    await expect(Trip.create({
      userId,
      title: 'Bad stop',
      days: [{ id: 'd1', stops: [{ id: 's1', note: 'missing destination fields' }] }],
    })).rejects.toThrow();
  });

  it('enforces a unique (userId, sourceLocalId) index, but only when sourceLocalId is set', async () => {
    await Trip.create({ userId, title: 'A', sourceLocalId: 'local-1' });
    await expect(Trip.create({ userId, title: 'B', sourceLocalId: 'local-1' })).rejects.toMatchObject({ code: 11000 });

    // Two ordinary trips with no sourceLocalId at all must not collide.
    await Trip.create({ userId, title: 'C' });
    await Trip.create({ userId, title: 'D' });
  });

  it('allows the same sourceLocalId for two different users', async () => {
    const otherUserId = new mongoose.Types.ObjectId();
    await Trip.create({ userId, title: 'A', sourceLocalId: 'local-1' });
    await expect(Trip.create({ userId: otherUserId, title: 'A copy', sourceLocalId: 'local-1' })).resolves.toBeTruthy();
  });

  it('rejects more than the maximum number of days', async () => {
    const days = Array.from({ length: 61 }, (_, i) => ({ id: `day_${i}`, stops: [] }));
    await expect(Trip.create({ userId, title: 'Too many days', days })).rejects.toThrow();
  });
});
