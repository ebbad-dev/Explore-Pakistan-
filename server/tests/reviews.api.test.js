import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { Review } from '../src/modules/reviews/review.model.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function createVerifiedUser({ email = 'traveler@example.com', password = 'password123', name = 'Traveler' } = {}) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name, email, passwordHash, emailVerified: true });
}

async function loginAgent(agent, email = 'traveler@example.com', password = 'password123') {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password });
}

function validDestinationPayload(overrides = {}) {
  return {
    slug: 'skardu', name: 'Skardu', region: 'gilgit-baltistan',
    coordinates: { lat: 35.3, lng: 75.6 },
    categories: ['lakes'], estimatedDuration: { minDays: 2, maxDays: 3 },
    ...overrides,
  };
}

async function makeDestination(overrides = {}) {
  return Destination.create(validDestinationPayload(overrides));
}

function validSubmission(overrides = {}) {
  return { destinationSlug: 'skardu', rating: 5, title: 'Beautiful', body: 'Loved it.', ...overrides };
}

describe('Reviews API (customer)', () => {
  beforeAll(async () => {
    await startTestDb();
    await User.init();
    await Destination.init();
    await Review.init();
  }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('authentication and CSRF', () => {
    it('rejects anonymous review submission', async () => {
      await makeDestination();
      const res = await request(app).post('/api/v1/reviews').send(validSubmission());
      expect(res.status).toBe(401);
    });

    it('rejects a mutation without a valid CSRF token', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.post('/api/v1/reviews').send(validSubmission());
      expect(res.status).toBe(403);
    });

    it('allows authenticated submission with a valid CSRF token', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission());
      expect(res.status).toBe(201);
    });

    it('rejects a suspended user per existing authentication behavior', async () => {
      await makeDestination();
      const user = await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      user.accountStatus = 'suspended';
      await user.save();
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission());
      expect(res.status).toBe(403);
    });

    it('serves public listing without authentication', async () => {
      await makeDestination();
      const res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.status).toBe(200);
    });

    it('requires authentication for /reviews/my', async () => {
      const res = await request(app).get('/api/v1/reviews/my');
      expect(res.status).toBe(401);
    });
  });

  describe('POST /reviews (submission)', () => {
    it('accepts a valid rating-only review', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send({ destinationSlug: 'skardu', rating: 4 });
      expect(res.status).toBe(201);
      expect(res.body.data.rating).toBe(4);
      expect(res.body.data.title).toBe('');
      expect(res.body.data.status).toBe('pending');
    });

    it('accepts a review with title and body', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission());
      expect(res.status).toBe(201);
      expect(res.body.data.title).toBe('Beautiful');
      expect(res.body.data.body).toBe('Loved it.');
    });

    it('rejects a missing destination slug', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ destinationSlug: undefined }));
      expect(res.status).toBe(400);
    });

    it('rejects a missing rating', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ rating: undefined }));
      expect(res.status).toBe(400);
    });

    it('rejects rating below 1', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ rating: 0 }));
      expect(res.status).toBe(400);
    });

    it('rejects rating above 5', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ rating: 6 }));
      expect(res.status).toBe(400);
    });

    it('rejects a fractional rating', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ rating: 3.5 }));
      expect(res.status).toBe(400);
    });

    it('rejects an oversized title', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ title: 'x'.repeat(121) }));
      expect(res.status).toBe(400);
    });

    it('rejects an oversized body', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ body: 'x'.repeat(2001) }));
      expect(res.status).toBe(400);
    });

    it('rejects unknown fields', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ extra: 'nope' }));
      expect(res.status).toBe(400);
    });

    it('rejects a review for an unpublished destination', async () => {
      await makeDestination({ isPublished: false });
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission());
      expect(res.status).toBe(404);
    });

    it('rejects a review for a missing destination', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ destinationSlug: 'nowhere' }));
      expect(res.status).toBe(404);
    });

    it('rejects a client-supplied userId', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ userId: '507f1f77bcf86cd799439011' }));
      expect(res.status).toBe(400);
    });

    it('rejects a client-supplied destinationId', async () => {
      const dest = await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ destinationId: dest._id.toString() }));
      expect(res.status).toBe(400);
    });

    it('rejects a client-supplied status', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ status: 'published' }));
      expect(res.status).toBe(400);
    });

    it('rejects client-supplied moderation metadata', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission({ moderation: { reason: 'x' } }));
      expect(res.status).toBe(400);
    });

    it('returns 409 for a duplicate review of the same destination', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      let csrf = await getCsrf(agent);
      await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission());
      csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission());
      expect(res.status).toBe(409);
      expect(await Review.countDocuments({})).toBe(1);
    });

    it('handles concurrent duplicate submissions without creating two records', async () => {
      await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const [first, second] = await Promise.all([
        agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission()),
        agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission()),
      ]);
      const statuses = [first.status, second.status].sort();
      expect(statuses).toEqual([201, 409]);
      expect(await Review.countDocuments({})).toBe(1);
    });
  });

  describe('GET /reviews/destination/:slug (public listing and aggregation)', () => {
    async function seedReviews(destinationId) {
      const ratings = [5, 5, 4, 3, 1];
      for (let i = 0; i < ratings.length; i += 1) {
        const user = await createVerifiedUser({ email: `u${i}@example.com` });
        await Review.create({ userId: user._id, destinationId, rating: ratings[i], status: 'published' });
      }
      return ratings;
    }

    it('shows only published reviews, hiding pending and rejected', async () => {
      const dest = await makeDestination();
      const published = await createVerifiedUser({ email: 'pub@example.com' });
      const pending = await createVerifiedUser({ email: 'pend@example.com' });
      const rejected = await createVerifiedUser({ email: 'rej@example.com' });
      await Review.create({ userId: published._id, destinationId: dest._id, rating: 5, status: 'published' });
      await Review.create({ userId: pending._id, destinationId: dest._id, rating: 4, status: 'pending' });
      await Review.create({
        userId: rejected._id, destinationId: dest._id, rating: 2, status: 'rejected',
        moderation: { moderatedByAdminId: published._id, moderatedAt: new Date(), reason: 'spam' },
      });

      const res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.summary.count).toBe(1);
    });

    it('computes the correct average, count, and distribution', async () => {
      const dest = await makeDestination();
      const ratings = await seedReviews(dest._id);
      const res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.summary.count).toBe(ratings.length);
      expect(res.body.data.summary.average).toBeCloseTo((5 + 5 + 4 + 3 + 1) / 5, 2);
      expect(res.body.data.summary.distribution).toEqual({ 1: 1, 2: 0, 3: 1, 4: 1, 5: 2 });
    });

    it('returns a null average and zero count when there are no published reviews', async () => {
      await makeDestination();
      const res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.summary.average).toBeNull();
      expect(res.body.data.summary.count).toBe(0);
      expect(res.body.data.summary.distribution).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
      expect(res.body.data.items).toEqual([]);
    });

    it('sorts by newest, highest, and lowest', async () => {
      const dest = await makeDestination();
      await seedReviews(dest._id);

      const newest = await request(app).get('/api/v1/reviews/destination/skardu?sort=newest');
      expect(newest.body.data.items[0].rating).toBe(1); // last seeded

      const highest = await request(app).get('/api/v1/reviews/destination/skardu?sort=highest');
      expect(highest.body.data.items[0].rating).toBe(5);

      const lowest = await request(app).get('/api/v1/reviews/destination/skardu?sort=lowest');
      expect(lowest.body.data.items[0].rating).toBe(1);
    });

    it('paginates and enforces the maximum limit', async () => {
      const dest = await makeDestination();
      await seedReviews(dest._id);

      const page1 = await request(app).get('/api/v1/reviews/destination/skardu?page=1&limit=2');
      expect(page1.body.data.items).toHaveLength(2);
      expect(page1.body.data.pagination.totalItems).toBe(5);
      expect(page1.body.data.pagination.totalPages).toBe(3);

      const tooBig = await request(app).get('/api/v1/reviews/destination/skardu?limit=999');
      expect(tooBig.status).toBe(400);
    });

    it('never leaks another destination\'s reviews or aggregate counts', async () => {
      const destA = await makeDestination({ slug: 'skardu', name: 'Skardu' });
      const destB = await makeDestination({ slug: 'hunza', name: 'Hunza' });
      const userA = await createVerifiedUser({ email: 'a@example.com' });
      const userB = await createVerifiedUser({ email: 'b@example.com' });
      await Review.create({ userId: userA._id, destinationId: destA._id, rating: 5, status: 'published' });
      await Review.create({ userId: userB._id, destinationId: destB._id, rating: 1, status: 'published' });

      const res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.summary.count).toBe(1);
      expect(res.body.data.summary.average).toBe(5);
    });

    it('does not expose author email or sensitive user fields', async () => {
      const dest = await makeDestination();
      const user = await createVerifiedUser({ email: 'secret@example.com', name: 'Reviewer Name' });
      await Review.create({ userId: user._id, destinationId: dest._id, rating: 5, status: 'published' });

      const res = await request(app).get('/api/v1/reviews/destination/skardu');
      const item = res.body.data.items[0];
      expect(item.authorName).toBe('Reviewer Name');
      expect(JSON.stringify(item)).not.toContain('secret@example.com');
      expect(item.userId).toBeUndefined();
      expect(item.email).toBeUndefined();
    });

    it('never exposes rejection reasons publicly', async () => {
      const dest = await makeDestination();
      const admin = await createVerifiedUser({ email: 'admin@example.com' });
      const user = await createVerifiedUser({ email: 'author@example.com' });
      await Review.create({
        userId: user._id, destinationId: dest._id, rating: 2, status: 'rejected',
        moderation: { moderatedByAdminId: admin._id, moderatedAt: new Date(), reason: 'Does not describe this destination.' },
      });

      const res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(JSON.stringify(res.body)).not.toContain('Does not describe this destination.');
    });
  });

  describe('GET /reviews/my', () => {
    it('returns the authenticated user\'s pending, published, and rejected reviews with the rejection reason', async () => {
      const destA = await makeDestination({ slug: 'skardu', name: 'Skardu' });
      const destB = await makeDestination({ slug: 'hunza', name: 'Hunza' });
      const destC = await makeDestination({ slug: 'naran', name: 'Naran' });
      const user = await createVerifiedUser();
      const admin = await createVerifiedUser({ email: 'admin@example.com' });

      await Review.create({ userId: user._id, destinationId: destA._id, rating: 4, status: 'pending' });
      await Review.create({ userId: user._id, destinationId: destB._id, rating: 5, status: 'published' });
      await Review.create({
        userId: user._id, destinationId: destC._id, rating: 2, status: 'rejected',
        moderation: { moderatedByAdminId: admin._id, moderatedAt: new Date(), reason: 'Not relevant.' },
      });

      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.get('/api/v1/reviews/my');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(3);

      const rejectedItem = res.body.data.items.find((i) => i.status === 'rejected');
      expect(rejectedItem.rejectionReason).toBe('Not relevant.');
      expect(rejectedItem.destination).toEqual({ name: 'Naran', slug: 'naran' });

      const pendingItem = res.body.data.items.find((i) => i.status === 'pending');
      expect(pendingItem.rejectionReason).toBeNull();
    });

    it('never returns another user\'s private reviews', async () => {
      const dest = await makeDestination();
      const owner = await createVerifiedUser({ email: 'owner@example.com' });
      await createVerifiedUser({ email: 'other@example.com' });
      await Review.create({ userId: owner._id, destinationId: dest._id, rating: 3, status: 'pending' });

      const agent = request.agent(app);
      await loginAgent(agent, 'other@example.com');
      const res = await agent.get('/api/v1/reviews/my');
      expect(res.body.data.items).toHaveLength(0);
    });

    it('paginates', async () => {
      const user = await createVerifiedUser();
      for (let i = 0; i < 3; i += 1) {
        const dest = await makeDestination({ slug: `d-${i}`, name: `D${i}` });
        await Review.create({ userId: user._id, destinationId: dest._id, rating: 3 });
      }
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.get('/api/v1/reviews/my?page=1&limit=2');
      expect(res.body.data.items).toHaveLength(2);
      expect(res.body.data.pagination.totalItems).toBe(3);
    });
  });

  describe('ownership: editing and deleting', () => {
    async function createOwnedReview({ status = 'published' } = {}) {
      const dest = await makeDestination();
      const owner = await createVerifiedUser({ email: 'owner@example.com' });
      const admin = await createVerifiedUser({ email: 'admin@example.com' });
      const moderation = status !== 'pending' ? { moderatedByAdminId: admin._id, moderatedAt: new Date(), reason: status === 'rejected' ? 'bad' : '' } : null;
      const review = status === 'rejected'
        ? await Review.create({ userId: owner._id, destinationId: dest._id, rating: 4, status, moderation })
        : await Review.create({ userId: owner._id, destinationId: dest._id, rating: 4, status, moderation: status === 'published' ? moderation : null });
      return { dest, review };
    }

    it('lets the owner edit their own review', async () => {
      const { review } = await createOwnedReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAgent(agent, 'owner@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf).send({ title: 'Updated title' });
      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe('Updated title');
    });

    it('returns a published review to pending and clears moderation metadata on edit', async () => {
      const { review } = await createOwnedReview({ status: 'published' });
      const agent = request.agent(app);
      await loginAgent(agent, 'owner@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf).send({ rating: 3 });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('pending');

      const stored = await Review.findById(review._id);
      expect(stored.status).toBe('pending');
      expect(stored.moderation).toBeNull();
    });

    it('returns a rejected review to pending and clears moderation metadata on edit', async () => {
      const { review } = await createOwnedReview({ status: 'rejected' });
      const agent = request.agent(app);
      await loginAgent(agent, 'owner@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf).send({ body: 'Revised.' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('pending');
      expect(res.body.data.rejectionReason).toBeNull();

      const stored = await Review.findById(review._id);
      expect(stored.moderation).toBeNull();
    });

    it('lets the owner delete their own review', async () => {
      const { review } = await createOwnedReview();
      const agent = request.agent(app);
      await loginAgent(agent, 'owner@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.delete(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf);
      expect(res.status).toBe(200);
      expect(await Review.findById(review._id)).toBeNull();
    });

    it('does not let another user edit the review', async () => {
      const { review } = await createOwnedReview();
      await createVerifiedUser({ email: 'intruder@example.com' });
      const agent = request.agent(app);
      await loginAgent(agent, 'intruder@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf).send({ rating: 1 });
      expect(res.status).toBe(404);

      const stored = await Review.findById(review._id);
      expect(stored.rating).toBe(4);
    });

    it('does not let another user delete the review', async () => {
      const { review } = await createOwnedReview();
      await createVerifiedUser({ email: 'intruder@example.com' });
      const agent = request.agent(app);
      await loginAgent(agent, 'intruder@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.delete(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf);
      expect(res.status).toBe(404);
      expect(await Review.findById(review._id)).not.toBeNull();
    });

    it('returns the same 404 for a missing review as for a foreign-owned one', async () => {
      const { review } = await createOwnedReview();
      await createVerifiedUser({ email: 'intruder@example.com' });
      const agent = request.agent(app);
      await loginAgent(agent, 'intruder@example.com');
      const csrf = await getCsrf(agent);

      const foreignOwned = await agent.patch(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf).send({ rating: 1 });
      const missing = await agent.patch('/api/v1/reviews/507f1f77bcf86cd799439011').set('x-csrf-token', csrf).send({ rating: 1 });
      expect(foreignOwned.status).toBe(missing.status);
      expect(foreignOwned.body.message).toBe(missing.body.message);
    });

    it('rejects a client attempt to change ownership or moderation metadata', async () => {
      const { review } = await createOwnedReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAgent(agent, 'owner@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf).send({ userId: '507f1f77bcf86cd799439011', status: 'published' });
      expect(res.status).toBe(400);
    });

    it('rejects an empty PATCH body', async () => {
      const { review } = await createOwnedReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAgent(agent, 'owner@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf).send({});
      expect(res.status).toBe(400);
    });
  });

  describe('aggregation accuracy after mutations', () => {
    it('a newly created pending review does not count toward the summary', async () => {
      const dest = await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission());

      const res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.summary.count).toBe(0);
    });

    it('editing a published review removes it from the summary while pending', async () => {
      const dest = await makeDestination();
      const owner = await createVerifiedUser({ email: 'owner@example.com' });
      await Review.create({ userId: owner._id, destinationId: dest._id, rating: 5, status: 'published' });

      let res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.summary.count).toBe(1);

      const review = await Review.findOne({ userId: owner._id });
      const agent = request.agent(app);
      await loginAgent(agent, 'owner@example.com');
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf).send({ rating: 1 });

      res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.summary.count).toBe(0);
    });

    it('deleting a published review removes it from the summary', async () => {
      const dest = await makeDestination();
      const owner = await createVerifiedUser({ email: 'owner@example.com' });
      const review = await Review.create({ userId: owner._id, destinationId: dest._id, rating: 5, status: 'published' });

      let res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.summary.count).toBe(1);

      const agent = request.agent(app);
      await loginAgent(agent, 'owner@example.com');
      const csrf = await getCsrf(agent);
      await agent.delete(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf);

      res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.summary.count).toBe(0);
    });

    it('accurately aggregates multiple published reviews with known ratings', async () => {
      const dest = await makeDestination();
      const ratings = [2, 4, 4, 5];
      for (let i = 0; i < ratings.length; i += 1) {
        const user = await createVerifiedUser({ email: `u${i}@example.com` });
        await Review.create({ userId: user._id, destinationId: dest._id, rating: ratings[i], status: 'published' });
      }
      const res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.summary.count).toBe(4);
      expect(res.body.data.summary.average).toBeCloseTo((2 + 4 + 4 + 5) / 4, 2);
    });
  });

  describe('rate limiting (isolated limiter configuration — not the shared test-env app)', () => {
    // The real routes skip rate limiting under NODE_ENV=test (see
    // review.routes.js's skipInTests), for the same reason auth.routes.js's
    // authLimiter does — so these build the same configuration in
    // isolation, with the skip removed, to prove the throttling itself
    // works, without making the rest of this file flaky.
    it('enforces the per-account submission threshold', async () => {
      const testApp = express();
      testApp.use(express.json());
      testApp.use((req, res, next) => { req.user = { _id: { toString: () => 'account-1' } }; next(); });
      testApp.use(rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: 5,
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: (req) => req.user._id.toString(),
      }));
      testApp.post('/test', (req, res) => res.json({ success: true }));

      for (let i = 0; i < 5; i += 1) {
        const res = await request(testApp).post('/test');
        expect(res.status).toBe(200);
      }
      const blocked = await request(testApp).post('/test');
      expect(blocked.status).toBe(429);
    });

    it('enforces IP-based abuse protection independently of the account limit', async () => {
      const testApp = express();
      testApp.use(express.json());
      testApp.use(rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: 20,
        standardHeaders: true,
        legacyHeaders: false,
      }));
      testApp.post('/test', (req, res) => res.json({ success: true }));

      for (let i = 0; i < 20; i += 1) {
        const res = await request(testApp).post('/test');
        expect(res.status).toBe(200);
      }
      const blocked = await request(testApp).post('/test');
      expect(blocked.status).toBe(429);
    });

    it('resets once the configured window elapses', async () => {
      const testApp = express();
      testApp.use(rateLimit({
        windowMs: 200,
        limit: 1,
        standardHeaders: true,
        legacyHeaders: false,
      }));
      testApp.post('/test', (req, res) => res.json({ success: true }));

      expect((await request(testApp).post('/test')).status).toBe(200);
      expect((await request(testApp).post('/test')).status).toBe(429);
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect((await request(testApp).post('/test')).status).toBe(200);
    });

    it('the real routes do not throttle this file\'s functional tests', async () => {
      const dest = await makeDestination();
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      for (let i = 0; i < 6; i += 1) {
        const csrf = await getCsrf(agent);
        const res = await agent.post('/api/v1/reviews').set('x-csrf-token', csrf).send(validSubmission());
        // The 6th+ attempt hits the duplicate-review conflict, not a 429 —
        // proving NODE_ENV=test's skip is actually in effect.
        expect(res.status).not.toBe(429);
      }
      expect(dest).toBeTruthy();
    });
  });
});
