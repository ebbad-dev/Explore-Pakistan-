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

describe('Trips API', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Trip.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('authentication', () => {
    it('requires authentication for every route', async () => {
      expect((await request(app).get('/api/v1/trips')).status).toBe(401);
      expect((await request(app).post('/api/v1/trips').send({})).status).toBe(401);
      expect((await request(app).get('/api/v1/trips/507f1f77bcf86cd799439011')).status).toBe(401);
      expect((await request(app).patch('/api/v1/trips/507f1f77bcf86cd799439011').send({})).status).toBe(401);
      expect((await request(app).delete('/api/v1/trips/507f1f77bcf86cd799439011')).status).toBe(401);
      expect((await request(app).post('/api/v1/trips/507f1f77bcf86cd799439011/duplicate')).status).toBe(401);
    });
  });

  describe('POST /trips', () => {
    it('creates a trip owned by the authenticated user', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.post('/api/v1/trips').set('x-csrf-token', csrfToken).send({ title: 'Hunza in April', startCity: 'Islamabad' });
      expect(res.status).toBe(201);
      expect(res.body.data.title).toBe('Hunza in April');

      const stored = await Trip.findById(res.body.data._id);
      expect(stored.userId.toString()).toBe((await User.findOne({ email: 'traveler@example.com' }))._id.toString());
    });

    it('resolves stop destination slugs and rejects an unknown one', async () => {
      const destination = await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const good = await agent.post('/api/v1/trips').set('x-csrf-token', csrfToken).send({
        title: 'Real stop',
        days: [{ id: 'day_1', stops: [{ id: 'stop_1', destinationSlug: destination.slug, note: 'arrive early' }] }],
      });
      expect(good.status).toBe(201);
      expect(good.body.data.days[0].stops[0].destinationName).toBe('Hunza Valley');
      expect(good.body.data.days[0].stops[0].id).toBe('stop_1');

      const bad = await agent.post('/api/v1/trips').set('x-csrf-token', csrfToken).send({
        title: 'Fake stop',
        days: [{ id: 'day_1', stops: [{ id: 'stop_1', destinationSlug: 'does-not-exist' }] }],
      });
      expect(bad.status).toBe(400);
    });

    it('rejects a client-sent userId outright — ownership always comes from the session, never the body', async () => {
      const otherUser = await createVerifiedUser({ email: 'other@example.com' });
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.post('/api/v1/trips').set('x-csrf-token', csrfToken).send({ title: 'Trip', userId: otherUser._id.toString() });
      expect(res.status).toBe(400); // userId isn't a recognized field — the strict schema rejects it, never silently drops it
      expect(await Trip.countDocuments({})).toBe(0);
    });

    it('requires a CSRF token', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.post('/api/v1/trips').send({ title: 'No csrf' });
      expect(res.status).toBe(403);
    });
  });

  describe('GET /trips', () => {
    it('returns only the current user\'s trips, paginated', async () => {
      const user = await createVerifiedUser();
      const otherUser = await createVerifiedUser({ email: 'other@example.com' });
      await Trip.create({ userId: user._id, title: 'Mine 1' });
      await Trip.create({ userId: user._id, title: 'Mine 2' });
      await Trip.create({ userId: otherUser._id, title: 'Not mine' });

      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.get('/api/v1/trips');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(2);
      expect(res.body.data.items.every((t) => t.title !== 'Not mine')).toBe(true);
      expect(res.body.data.pagination.total).toBe(2);
    });
  });

  describe('GET /trips/:id', () => {
    it('returns the trip when it belongs to the caller', async () => {
      const user = await createVerifiedUser();
      const trip = await Trip.create({ userId: user._id, title: 'Mine' });
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.get(`/api/v1/trips/${trip._id}`);
      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe('Mine');
    });

    it('returns 404 (not 403) for another user\'s trip', async () => {
      const otherUser = await createVerifiedUser({ email: 'other@example.com' });
      const trip = await Trip.create({ userId: otherUser._id, title: 'Not mine' });
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.get(`/api/v1/trips/${trip._id}`);
      expect(res.status).toBe(404);
    });

    it('returns 404 for a nonexistent trip id', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.get('/api/v1/trips/507f1f77bcf86cd799439011');
      expect(res.status).toBe(404);
    });

    it('returns 400 for a malformed id', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.get('/api/v1/trips/not-a-valid-id');
      expect(res.status).toBe(400);
    });
  });

  describe('PATCH /trips/:id', () => {
    it('updates only the caller\'s own trip', async () => {
      const user = await createVerifiedUser();
      const trip = await Trip.create({ userId: user._id, title: 'Before' });
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/trips/${trip._id}`).set('x-csrf-token', csrfToken).send({ title: 'After' });
      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe('After');
    });

    it('cannot update another user\'s trip (404, not 403)', async () => {
      const otherUser = await createVerifiedUser({ email: 'other@example.com' });
      const trip = await Trip.create({ userId: otherUser._id, title: 'Not mine' });
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/trips/${trip._id}`).set('x-csrf-token', csrfToken).send({ title: 'Hijacked' });
      expect(res.status).toBe(404);
      expect((await Trip.findById(trip._id)).title).toBe('Not mine');
    });

    it('preserves fields that were not part of the update', async () => {
      const user = await createVerifiedUser();
      const trip = await Trip.create({ userId: user._id, title: 'Trip', startCity: 'Lahore', notes: 'keep me' });
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/trips/${trip._id}`).set('x-csrf-token', csrfToken).send({ startCity: 'Karachi' });
      expect(res.status).toBe(200);
      expect(res.body.data.startCity).toBe('Karachi');
      expect(res.body.data.notes).toBe('keep me');
    });

    it('rejects an attempt to change userId via the body', async () => {
      const user = await createVerifiedUser();
      const otherUser = await createVerifiedUser({ email: 'other@example.com' });
      const trip = await Trip.create({ userId: user._id, title: 'Mine' });
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/trips/${trip._id}`).set('x-csrf-token', csrfToken).send({ userId: otherUser._id.toString() });
      expect(res.status).toBe(400); // rejected by the strict Zod schema — userId isn't a recognized field
      expect((await Trip.findById(trip._id)).userId.toString()).toBe(user._id.toString());
    });

    it('re-resolves destination slugs when days are updated', async () => {
      const destination = await makeDestination();
      const user = await createVerifiedUser();
      const trip = await Trip.create({ userId: user._id, title: 'Mine' });
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/trips/${trip._id}`).set('x-csrf-token', csrfToken).send({
        days: [{ id: 'day_1', stops: [{ id: 'stop_1', destinationSlug: destination.slug }] }],
      });
      expect(res.status).toBe(200);
      expect(res.body.data.days[0].stops[0].destinationName).toBe('Hunza Valley');
    });
  });

  describe('DELETE /trips/:id', () => {
    it('deletes only the caller\'s own trip', async () => {
      const user = await createVerifiedUser();
      const trip = await Trip.create({ userId: user._id, title: 'Delete me' });
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.delete(`/api/v1/trips/${trip._id}`).set('x-csrf-token', csrfToken);
      expect(res.status).toBe(200);
      expect(await Trip.findById(trip._id)).toBeNull();
    });

    it('cannot delete another user\'s trip (404)', async () => {
      const otherUser = await createVerifiedUser({ email: 'other@example.com' });
      const trip = await Trip.create({ userId: otherUser._id, title: 'Not mine' });
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.delete(`/api/v1/trips/${trip._id}`).set('x-csrf-token', csrfToken);
      expect(res.status).toBe(404);
      expect(await Trip.findById(trip._id)).not.toBeNull();
    });
  });

  describe('POST /trips/:id/duplicate', () => {
    it('creates an independent copy with fresh day/stop ids', async () => {
      const destination = await makeDestination();
      const user = await createVerifiedUser();
      const trip = await Trip.create({
        userId: user._id,
        title: 'Original',
        days: [{ id: 'day_1', stops: [{ id: 'stop_1', destinationSlug: destination.slug, destinationId: destination._id, destinationName: destination.name }] }],
      });
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.post(`/api/v1/trips/${trip._id}/duplicate`).set('x-csrf-token', csrfToken);
      expect(res.status).toBe(201);
      expect(res.body.data.title).toBe('Original (copy)');
      expect(res.body.data._id).not.toBe(trip._id.toString());
      expect(res.body.data.days[0].id).not.toBe('day_1');
      expect(res.body.data.days[0].stops[0].id).not.toBe('stop_1');
      expect(res.body.data.days[0].stops[0].destinationSlug).toBe(destination.slug);

      // The original is untouched.
      expect((await Trip.findById(trip._id)).days[0].id).toBe('day_1');
    });

    it('cannot duplicate another user\'s trip (404)', async () => {
      const otherUser = await createVerifiedUser({ email: 'other@example.com' });
      const trip = await Trip.create({ userId: otherUser._id, title: 'Not mine' });
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.post(`/api/v1/trips/${trip._id}/duplicate`).set('x-csrf-token', csrfToken);
      expect(res.status).toBe(404);
      expect(await Trip.countDocuments({})).toBe(1); // no duplicate was created
    });
  });
});
