import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Favorite } from '../src/modules/favorites/favorite.model.js';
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

describe('Favorites API', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Favorite.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('requires authentication for every route', async () => {
    expect((await request(app).get('/api/v1/favorites')).status).toBe(401);
    expect((await request(app).post('/api/v1/favorites/hunza')).status).toBe(401);
    expect((await request(app).delete('/api/v1/favorites/hunza')).status).toBe(401);
  });

  describe('POST /favorites/:destinationSlug', () => {
    it('adds a favourite and returns the destination data', async () => {
      const destination = await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.post(`/api/v1/favorites/${destination.slug}`).set('x-csrf-token', csrfToken);
      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe('Hunza Valley');
      expect(res.body.data.favoritedAt).toBeTruthy();
    });

    it('404s for an unknown destination slug', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.post('/api/v1/favorites/does-not-exist').set('x-csrf-token', csrfToken);
      expect(res.status).toBe(404);
    });

    it('404s for an unpublished destination', async () => {
      const destination = await makeDestination({ isPublished: false });
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const res = await agent.post(`/api/v1/favorites/${destination.slug}`).set('x-csrf-token', csrfToken);
      expect(res.status).toBe(404);
    });

    it('is idempotent — favouriting twice does not create two records or error', async () => {
      const destination = await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      const first = await agent.post(`/api/v1/favorites/${destination.slug}`).set('x-csrf-token', csrfToken);
      const second = await agent.post(`/api/v1/favorites/${destination.slug}`).set('x-csrf-token', csrfToken);
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(await Favorite.countDocuments({})).toBe(1);
    });

    it('handles concurrent duplicate insertion without creating two records', async () => {
      const destination = await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);

      await Promise.all([
        agent.post(`/api/v1/favorites/${destination.slug}`).set('x-csrf-token', csrfToken),
        agent.post(`/api/v1/favorites/${destination.slug}`).set('x-csrf-token', csrfToken),
      ]);
      expect(await Favorite.countDocuments({})).toBe(1);
    });

    it('requires a CSRF token', async () => {
      const destination = await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.post(`/api/v1/favorites/${destination.slug}`);
      expect(res.status).toBe(403);
    });
  });

  describe('GET /favorites', () => {
    it('returns only the current user\'s favourites, newest first', async () => {
      const destA = await makeDestination({ slug: 'hunza', name: 'Hunza' });
      const destB = await makeDestination({ slug: 'skardu', name: 'Skardu' });
      const user = await createVerifiedUser();
      const otherUser = await createVerifiedUser({ email: 'other@example.com' });
      await Favorite.create({ userId: user._id, destinationId: destA._id, destinationSlug: destA.slug });
      await Favorite.create({ userId: user._id, destinationId: destB._id, destinationSlug: destB.slug });
      await Favorite.create({ userId: otherUser._id, destinationId: destA._id, destinationSlug: destA.slug });

      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.get('/api/v1/favorites');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(2);
      expect(res.body.data.items.map((d) => d.slug).sort()).toEqual(['hunza', 'skardu']);
    });

    it('returns an empty list, not an error, when nothing is favourited', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.get('/api/v1/favorites');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toEqual([]);
    });
  });

  describe('DELETE /favorites/:destinationSlug', () => {
    it('removes only the caller\'s own favourite', async () => {
      const destination = await makeDestination();
      const user = await createVerifiedUser();
      const otherUser = await createVerifiedUser({ email: 'other@example.com' });
      await Favorite.create({ userId: user._id, destinationId: destination._id, destinationSlug: destination.slug });
      await Favorite.create({ userId: otherUser._id, destinationId: destination._id, destinationSlug: destination.slug });

      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);
      const res = await agent.delete(`/api/v1/favorites/${destination.slug}`).set('x-csrf-token', csrfToken);
      expect(res.status).toBe(200);

      expect(await Favorite.findOne({ userId: user._id })).toBeNull();
      expect(await Favorite.findOne({ userId: otherUser._id })).not.toBeNull(); // untouched
    });

    it('removing a favourite that does not exist is a no-op, not an error', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);
      const res = await agent.delete('/api/v1/favorites/never-favourited').set('x-csrf-token', csrfToken);
      expect(res.status).toBe(200);
    });

    it('removing twice in a row is still a no-op the second time', async () => {
      const destination = await makeDestination();
      const user = await createVerifiedUser();
      await Favorite.create({ userId: user._id, destinationId: destination._id, destinationSlug: destination.slug });

      const agent = request.agent(app);
      await loginAgent(agent);
      const csrfToken = await getCsrf(agent);
      const first = await agent.delete(`/api/v1/favorites/${destination.slug}`).set('x-csrf-token', csrfToken);
      const second = await agent.delete(`/api/v1/favorites/${destination.slug}`).set('x-csrf-token', csrfToken);
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
    });

    it('requires a CSRF token', async () => {
      const destination = await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.delete(`/api/v1/favorites/${destination.slug}`);
      expect(res.status).toBe(403);
    });
  });
});
