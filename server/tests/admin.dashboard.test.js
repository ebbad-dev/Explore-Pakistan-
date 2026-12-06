import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { Story } from '../src/modules/stories/story.model.js';
import { Package } from '../src/modules/packages/package.model.js';
import { BookingRequest } from '../src/modules/booking-requests/bookingRequest.model.js';
import { Review } from '../src/modules/reviews/review.model.js';
import mongoose from 'mongoose';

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

function destinationFixture(overrides = {}) {
  return Destination.create({
    slug: `dest-${Math.random().toString(36).slice(2)}`, name: 'X', region: 'punjab',
    coordinates: { lat: 31, lng: 74 }, categories: ['city'],
    estimatedDuration: { minDays: 1, maxDays: 2 },
    ...overrides,
  });
}

function reviewFixture(overrides = {}) {
  return Review.create({
    userId: new mongoose.Types.ObjectId(), destinationId: new mongoose.Types.ObjectId(), rating: 4,
    ...overrides,
  });
}

describe('GET /admin/dashboard', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Package.init(); await BookingRequest.init(); await Review.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('requires authentication and the admin role', async () => {
    expect((await request(app).get('/api/v1/admin/dashboard')).status).toBe(401);
  });

  it('returns real aggregate counts, not hardcoded numbers', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent); // counts as 1 user (the admin itself)

    await destinationFixture({ isPublished: true });
    await destinationFixture({ isPublished: false });
    await Story.create({ slug: 's1', title: 'S1', category: 'food', isPublished: true });

    const res = await agent.get('/api/v1/admin/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.data.users.total).toBe(1);
    expect(res.body.data.destinations).toEqual({ total: 2, published: 1, unpublished: 1 });
    expect(res.body.data.stories).toEqual({ total: 1, published: 1, unpublished: 0 });
    expect(Array.isArray(res.body.data.recentActivity)).toBe(true);
  });

  it('includes real booking-request status counts, not hardcoded numbers', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);

    const pkg = await Package.create({
      slug: 'fixture-pkg', title: 'Fixture', destinationSlugs: ['hunza'],
      operator: { name: 'Op', sourceUrl: 'https://op.example.com' },
      priceVerifiedAt: new Date(), priceAmount: 1000, durationLabel: '1 day', duration: { minDays: 1, maxDays: 1 },
    });
    const snapshot = {
      slug: pkg.slug, title: pkg.title, operatorName: 'Op', operatorSourceUrl: 'https://op.example.com',
      destinationSlugs: ['hunza'], durationLabel: '1 day', priceAmount: 1000, currency: 'PKR',
      priceBasis: 'not-stated', priceQualifier: 'starting-from', priceVerifiedAt: new Date(),
    };
    const userId = new mongoose.Types.ObjectId();
    const base = {
      userId, packageId: pkg._id, packageSnapshot: snapshot,
      startDate: '2026-07-01', endDate: '2026-07-02', travelerCount: 1,
      customerName: 'C', customerEmail: 'c@example.com', preferredContactMethod: 'email',
    };
    await BookingRequest.create({ ...base, requestNumber: 'EP-1', status: 'pending' });
    await BookingRequest.create({ ...base, requestNumber: 'EP-2', status: 'pending' });
    await BookingRequest.create({ ...base, requestNumber: 'EP-3', status: 'confirmed' });

    const res = await agent.get('/api/v1/admin/dashboard');
    expect(res.body.data.bookingRequests.total).toBe(3);
    expect(res.body.data.bookingRequests.pending).toBe(2);
    expect(res.body.data.bookingRequests.confirmed).toBe(1);
    expect(res.body.data.bookingRequests.declined).toBe(0);
    expect(res.body.data.bookingRequests.recent).toHaveLength(3);
  });

  it('includes recent admin activity drawn from real audit log entries', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    await agent.post('/api/v1/admin/stories').set('x-csrf-token', csrf).send({ title: 'New', slug: 'new', category: 'food' });

    const res = await agent.get('/api/v1/admin/dashboard');
    expect(res.body.data.recentActivity.length).toBeGreaterThan(0);
    expect(res.body.data.recentActivity[0].action).toBe('story.create');
    expect(res.body.data.recentActivity[0].actor.email).toBe('admin@example.com');
  });

  describe('reviews', () => {
    it('reports all-zero counts when there are no reviews', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);

      const res = await agent.get('/api/v1/admin/dashboard');
      expect(res.body.data.reviews).toEqual({ total: 0, pending: 0, published: 0, rejected: 0 });
    });

    it('counts multiple pending reviews', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      await reviewFixture({ status: 'pending' });
      await reviewFixture({ status: 'pending' });
      await reviewFixture({ status: 'pending' });

      const res = await agent.get('/api/v1/admin/dashboard');
      expect(res.body.data.reviews).toEqual({ total: 3, pending: 3, published: 0, rejected: 0 });
    });

    it('counts multiple published reviews', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      await reviewFixture({ status: 'published' });
      await reviewFixture({ status: 'published' });

      const res = await agent.get('/api/v1/admin/dashboard');
      expect(res.body.data.reviews).toEqual({ total: 2, pending: 0, published: 2, rejected: 0 });
    });

    it('counts multiple rejected reviews', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const adminId = new mongoose.Types.ObjectId();
      await reviewFixture({ status: 'rejected', moderation: { moderatedByAdminId: adminId, moderatedAt: new Date(), reason: 'spam' } });
      await reviewFixture({ status: 'rejected', moderation: { moderatedByAdminId: adminId, moderatedAt: new Date(), reason: 'spam' } });

      const res = await agent.get('/api/v1/admin/dashboard');
      expect(res.body.data.reviews).toEqual({ total: 2, pending: 0, published: 0, rejected: 2 });
    });

    it('reports a correct total across a mix of statuses, equal to pending + published + rejected', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const adminId = new mongoose.Types.ObjectId();
      await reviewFixture({ status: 'pending' });
      await reviewFixture({ status: 'pending' });
      await reviewFixture({ status: 'published' });
      await reviewFixture({ status: 'rejected', moderation: { moderatedByAdminId: adminId, moderatedAt: new Date(), reason: 'spam' } });

      const res = await agent.get('/api/v1/admin/dashboard');
      const { total, pending, published, rejected } = res.body.data.reviews;
      expect(total).toBe(4);
      expect(pending).toBe(2);
      expect(published).toBe(1);
      expect(rejected).toBe(1);
      expect(total).toBe(pending + published + rejected);
    });

    it('updates after a status transition (moderation) moves a review between buckets', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const review = await reviewFixture({ status: 'pending' });

      let res = await agent.get('/api/v1/admin/dashboard');
      expect(res.body.data.reviews).toEqual({ total: 1, pending: 1, published: 0, rejected: 0 });

      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });

      res = await agent.get('/api/v1/admin/dashboard');
      expect(res.body.data.reviews).toEqual({ total: 1, pending: 0, published: 1, rejected: 0 });
    });

    it('updates after a review is deleted', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const review = await reviewFixture({ status: 'pending' });
      await reviewFixture({ status: 'published' });

      let res = await agent.get('/api/v1/admin/dashboard');
      expect(res.body.data.reviews.total).toBe(2);

      const csrf = await getCsrf(agent);
      await agent.delete(`/api/v1/admin/reviews/${review._id}`).set('x-csrf-token', csrf);

      res = await agent.get('/api/v1/admin/dashboard');
      expect(res.body.data.reviews).toEqual({ total: 1, pending: 0, published: 1, rejected: 0 });
    });

    it('leaves every other dashboard field intact', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      await destinationFixture({ isPublished: true });
      await reviewFixture({ status: 'pending' });

      const res = await agent.get('/api/v1/admin/dashboard');
      expect(res.body.data.users.total).toBe(1);
      expect(res.body.data.destinations).toEqual({ total: 1, published: 1, unpublished: 0 });
      expect(res.body.data.bookingRequests.total).toBe(0);
      expect(Array.isArray(res.body.data.recentActivity)).toBe(true);
    });

    it('never exposes review content or author information in the dashboard statistics', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      await reviewFixture({ status: 'pending', title: 'Private title', body: 'Private body text.' });

      const res = await agent.get('/api/v1/admin/dashboard');
      expect(res.body.data.reviews).toEqual({ total: 1, pending: 1, published: 0, rejected: 0 });
      const serialized = JSON.stringify(res.body.data.reviews);
      expect(serialized).not.toContain('Private title');
      expect(serialized).not.toContain('Private body text.');
    });
  });
});

describe('GET /admin/audit-logs', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('requires admin', async () => {
    expect((await request(app).get('/api/v1/admin/audit-logs')).status).toBe(401);
  });

  it('lists entries, newest first, with pagination, and never exposes a secret field', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    let csrf = await getCsrf(agent);
    await agent.post('/api/v1/admin/stories').set('x-csrf-token', csrf).send({ title: 'A', slug: 'a', category: 'food' });
    csrf = await getCsrf(agent);
    await agent.post('/api/v1/admin/stories').set('x-csrf-token', csrf).send({ title: 'B', slug: 'b', category: 'food' });

    const res = await agent.get('/api/v1/admin/audit-logs');
    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBe(2);
    expect(res.body.data.items[0].summary).toContain('"B"');
    expect(res.body.data.pagination.total).toBe(2);
    const serialized = JSON.stringify(res.body.data);
    expect(serialized).not.toMatch(/passwordHash|csrfToken|sessionId/i);
  });

  it('filters by resourceType', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    await agent.post('/api/v1/admin/stories').set('x-csrf-token', csrf).send({ title: 'A', slug: 'a', category: 'food' });

    const res = await agent.get('/api/v1/admin/audit-logs?resourceType=Destination');
    expect(res.body.data.items).toHaveLength(0);
  });
});
