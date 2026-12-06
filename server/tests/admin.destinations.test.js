import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { Trip } from '../src/modules/trips/trip.model.js';
import { Favorite } from '../src/modules/favorites/favorite.model.js';
import { Review } from '../src/modules/reviews/review.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function loginAsAdmin(agent, email = 'admin@example.com') {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  await User.create({ name: 'Admin', email, passwordHash, emailVerified: true, role: 'admin' });
  const csrfToken = await getCsrf(agent);
  await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password: 'password123' });
}

async function loginAsTraveler(agent, email = 'traveler@example.com') {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  await User.create({ name: 'Traveler', email, passwordHash, emailVerified: true, role: 'traveler' });
  const csrfToken = await getCsrf(agent);
  await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password: 'password123' });
}

function validDestinationPayload(overrides = {}) {
  return {
    slug: 'new-place', name: 'New Place', region: 'punjab',
    coordinates: { lat: 31.5, lng: 74.3 },
    categories: ['city'],
    estimatedDuration: { minDays: 1, maxDays: 2 },
    ...overrides,
  };
}

function destinationFixture(overrides = {}) {
  return Destination.create(validDestinationPayload({ slug: `fixture-${Math.random().toString(36).slice(2)}`, ...overrides }));
}

describe('Admin destination management', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Destination.init(); await Review.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('authorization', () => {
    it('rejects unauthenticated requests with 401', async () => {
      expect((await request(app).get('/api/v1/admin/destinations')).status).toBe(401);
      expect((await request(app).post('/api/v1/admin/destinations').send({})).status).toBe(401);
    });

    it('rejects a traveler with 403', async () => {
      const agent = request.agent(app);
      await loginAsTraveler(agent);
      expect((await agent.get('/api/v1/admin/destinations')).status).toBe(403);
    });
  });

  it('creates a destination, logs it, and makes it available on the public API', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);

    const res = await agent.post('/api/v1/admin/destinations').set('x-csrf-token', csrf).send(validDestinationPayload());
    expect(res.status).toBe(201);
    expect(res.body.data.slug).toBe('new-place');

    expect((await request(app).get('/api/v1/destinations/new-place')).status).toBe(200);
    const logs = await AuditLog.find({ action: 'destination.create' }).lean();
    expect(logs).toHaveLength(1);
  });

  it('rejects a duplicate slug', async () => {
    await destinationFixture({ slug: 'taken' });
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/admin/destinations').set('x-csrf-token', csrf).send(validDestinationPayload({ slug: 'taken' }));
    expect(res.status).toBe(400);
  });

  it('rejects an invalid region/category and malformed coordinates/duration', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    expect((await agent.post('/api/v1/admin/destinations').set('x-csrf-token', csrf).send(validDestinationPayload({ region: 'atlantis' }))).status).toBe(400);
    expect((await agent.post('/api/v1/admin/destinations').set('x-csrf-token', csrf).send(validDestinationPayload({ categories: ['not-a-category'] }))).status).toBe(400);
    expect((await agent.post('/api/v1/admin/destinations').set('x-csrf-token', csrf).send(validDestinationPayload({ coordinates: { lat: 200, lng: 74 } }))).status).toBe(400);
    expect((await agent.post('/api/v1/admin/destinations').set('x-csrf-token', csrf).send(validDestinationPayload({ estimatedDuration: { minDays: 5, maxDays: 2 } }))).status).toBe(400);
  });

  it('rejects an image without alt text', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/admin/destinations').set('x-csrf-token', csrf).send(validDestinationPayload({ images: [{ url: '/x.webp', alt: '' }] }));
    expect(res.status).toBe(400);
  });

  it('updates only the fields sent, preserving everything else', async () => {
    const dest = await destinationFixture({ name: 'Original', tagline: 'Original tagline' });
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);

    const res = await agent.patch(`/api/v1/admin/destinations/${dest._id}`).set('x-csrf-token', csrf).send({ name: 'Updated' });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Updated');
    expect(res.body.data.tagline).toBe('Original tagline');
  });

  it('logs a publish/unpublish transition distinctly from an ordinary update', async () => {
    const dest = await destinationFixture({ isPublished: true });
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    let csrf = await getCsrf(agent);
    await agent.patch(`/api/v1/admin/destinations/${dest._id}`).set('x-csrf-token', csrf).send({ isPublished: false });

    const logs = await AuditLog.find({ resourceId: dest._id }).lean();
    expect(logs.map((l) => l.action)).toContain('destination.unpublish');

    expect((await request(app).get(`/api/v1/destinations/${dest.slug}`)).status).toBe(404);
  });

  it('404s for a nonexistent id, 400 for a malformed one', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    expect((await agent.get('/api/v1/admin/destinations/507f1f77bcf86cd799439011')).status).toBe(404);
    expect((await agent.get('/api/v1/admin/destinations/not-an-id')).status).toBe(400);
  });

  it('refuses to hard-delete a destination referenced by a trip stop, and succeeds once nothing references it', async () => {
    const dest = await destinationFixture();
    const traveler = await User.create({ name: 'Owner', email: 'owner@example.com', passwordHash: 'x', role: 'traveler' });
    await Trip.create({
      userId: traveler._id, title: 'Trip',
      days: [{ id: 'day_1', stops: [{ id: 'stop_1', destinationSlug: dest.slug, destinationId: dest._id, destinationName: dest.name }] }],
    });

    const agent = request.agent(app);
    await loginAsAdmin(agent);
    let csrf = await getCsrf(agent);
    const blocked = await agent.delete(`/api/v1/admin/destinations/${dest._id}`).set('x-csrf-token', csrf);
    expect(blocked.status).toBe(409);
    expect(await Destination.findById(dest._id)).not.toBeNull();

    await Trip.deleteMany({});
    csrf = await getCsrf(agent);
    const allowed = await agent.delete(`/api/v1/admin/destinations/${dest._id}`).set('x-csrf-token', csrf);
    expect(allowed.status).toBe(200);
    expect(await Destination.findById(dest._id)).toBeNull();
  });

  it('refuses to hard-delete a destination referenced by a favourite', async () => {
    const dest = await destinationFixture();
    const traveler = await User.create({ name: 'Owner Two', email: 'owner2@example.com', passwordHash: 'x', role: 'traveler' });
    await Favorite.create({ userId: traveler._id, destinationId: dest._id, destinationSlug: dest.slug });

    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    const res = await agent.delete(`/api/v1/admin/destinations/${dest._id}`).set('x-csrf-token', csrf);
    expect(res.status).toBe(409);
  });

  it('requires CSRF on every mutation', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    expect((await agent.post('/api/v1/admin/destinations').send(validDestinationPayload())).status).toBe(403);
  });

  describe('review reference protection (Phase 9B)', () => {
    it('refuses to hard-delete a destination referenced by a review, and succeeds once the review is removed', async () => {
      const dest = await destinationFixture();
      const traveler = await User.create({ name: 'Reviewer', email: 'reviewer@example.com', passwordHash: 'x', role: 'traveler' });
      const review = await Review.create({ userId: traveler._id, destinationId: dest._id, rating: 5 });

      const agent = request.agent(app);
      await loginAsAdmin(agent);
      let csrf = await getCsrf(agent);
      const blocked = await agent.delete(`/api/v1/admin/destinations/${dest._id}`).set('x-csrf-token', csrf);
      expect(blocked.status).toBe(409);
      expect(blocked.body.message).toMatch(/review/i);
      expect(await Destination.findById(dest._id)).not.toBeNull();

      await Review.deleteOne({ _id: review._id });
      csrf = await getCsrf(agent);
      const allowed = await agent.delete(`/api/v1/admin/destinations/${dest._id}`).set('x-csrf-token', csrf);
      expect(allowed.status).toBe(200);
      expect(await Destination.findById(dest._id)).toBeNull();
    });

    it('still allows deletion when no trips, favourites, or reviews reference the destination', async () => {
      const dest = await destinationFixture();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.delete(`/api/v1/admin/destinations/${dest._id}`).set('x-csrf-token', csrf);
      expect(res.status).toBe(200);
      expect(await Destination.findById(dest._id)).toBeNull();
    });

    it('existing trip and favourite protections still work alongside the new review check', async () => {
      const dest = await destinationFixture();
      const traveler = await User.create({ name: 'Owner Three', email: 'owner3@example.com', passwordHash: 'x', role: 'traveler' });
      await Trip.create({
        userId: traveler._id, title: 'Trip',
        days: [{ id: 'day_1', stops: [{ id: 'stop_1', destinationSlug: dest.slug, destinationId: dest._id, destinationName: dest.name }] }],
      });

      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.delete(`/api/v1/admin/destinations/${dest._id}`).set('x-csrf-token', csrf);
      expect(res.status).toBe(409);
    });
  });
});
