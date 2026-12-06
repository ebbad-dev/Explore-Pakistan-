import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Trip } from '../src/modules/trips/trip.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function createVerifiedUser({ email = 'traveler@example.com', password = 'password123' } = {}) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name: 'Traveler', email, passwordHash, emailVerified: true });
}

async function loginAgent(agent, email = 'traveler@example.com', password = 'password123') {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password });
}

async function makeDestination(overrides = {}) {
  return Destination.create({
    slug: 'hunza', name: 'Hunza Valley', region: 'gilgit-baltistan',
    coordinates: { lat: 36.3, lng: 74.6 },
    categories: ['mountains'], estimatedDuration: { minDays: 2, maxDays: 4 },
    ...overrides,
  });
}

function localTrip(id, overrides = {}) {
  return { id, title: 'Hunza in April', startCity: 'Islamabad', groupSize: 2, ...overrides };
}

describe('POST /trips/import', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Trip.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('requires authentication', async () => {
    const res = await request(app).post('/api/v1/trips/import').send({ trips: [] });
    expect(res.status).toBe(401);
  });

  it('imports a local trip and tags it with sourceLocalId', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);

    const res = await agent.post('/api/v1/trips/import').set('x-csrf-token', csrfToken)
      .send({ trips: [localTrip('local-1')] });
    expect(res.status).toBe(200);
    expect(res.body.data.imported).toHaveLength(1);
    expect(res.body.data.imported[0].sourceLocalId).toBe('local-1');
    expect(res.body.data.skipped).toHaveLength(0);
    expect(res.body.data.failed).toHaveLength(0);

    const stored = await Trip.findOne({ sourceLocalId: 'local-1' });
    expect(stored.title).toBe('Hunza in April');
  });

  it('resolves day/stop destination slugs during import', async () => {
    await makeDestination();
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);

    const res = await agent.post('/api/v1/trips/import').set('x-csrf-token', csrfToken).send({
      trips: [localTrip('local-1', { days: [{ id: 'day_1', stops: [{ id: 'stop_1', destinationSlug: 'hunza' }] }] })],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.imported[0].trip.days[0].stops[0].destinationName).toBe('Hunza Valley');
  });

  it('is idempotent — re-importing the same local trip skips it instead of duplicating', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);

    await agent.post('/api/v1/trips/import').set('x-csrf-token', csrfToken).send({ trips: [localTrip('local-1')] });
    const second = await agent.post('/api/v1/trips/import').set('x-csrf-token', csrfToken).send({ trips: [localTrip('local-1')] });

    expect(second.status).toBe(200);
    expect(second.body.data.imported).toHaveLength(0);
    expect(second.body.data.skipped).toHaveLength(1);
    expect(await Trip.countDocuments({ sourceLocalId: 'local-1' })).toBe(1);
  });

  it('handles two concurrent import requests for the same local trip without duplicating', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);

    const body = { trips: [localTrip('local-race')] };
    const [a, b] = await Promise.all([
      agent.post('/api/v1/trips/import').set('x-csrf-token', csrfToken).send(body),
      agent.post('/api/v1/trips/import').set('x-csrf-token', csrfToken).send(body),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await Trip.countDocuments({ sourceLocalId: 'local-race' })).toBe(1);
  });

  it('reports a trip with an unknown destination as failed without aborting the rest of the batch', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);

    const res = await agent.post('/api/v1/trips/import').set('x-csrf-token', csrfToken).send({
      trips: [
        localTrip('local-bad', { days: [{ id: 'day_1', stops: [{ id: 'stop_1', destinationSlug: 'nowhere' }] }] }),
        localTrip('local-good'),
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.failed).toHaveLength(1);
    expect(res.body.data.failed[0].sourceLocalId).toBe('local-bad');
    expect(res.body.data.imported).toHaveLength(1);
    expect(res.body.data.imported[0].sourceLocalId).toBe('local-good');
  });

  it('keeps imports scoped to the importing user — a different user can reuse the same local id', async () => {
    await createVerifiedUser({ email: 'a@example.com' });
    await createVerifiedUser({ email: 'b@example.com' });
    const agentA = request.agent(app);
    await loginAgent(agentA, 'a@example.com');
    const csrfA = await getCsrf(agentA);
    await agentA.post('/api/v1/trips/import').set('x-csrf-token', csrfA).send({ trips: [localTrip('shared-local-id')] });

    const agentB = request.agent(app);
    await loginAgent(agentB, 'b@example.com');
    const csrfB = await getCsrf(agentB);
    const res = await agentB.post('/api/v1/trips/import').set('x-csrf-token', csrfB).send({ trips: [localTrip('shared-local-id')] });

    expect(res.body.data.imported).toHaveLength(1);
    expect(await Trip.countDocuments({ sourceLocalId: 'shared-local-id' })).toBe(2);
  });

  it('requires CSRF', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const res = await agent.post('/api/v1/trips/import').send({ trips: [localTrip('local-1')] });
    expect(res.status).toBe(403);
  });
});
