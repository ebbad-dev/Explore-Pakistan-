import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { Review } from '../src/modules/reviews/review.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';
import mongoose from 'mongoose';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function createUser({ email, password = 'password123', role = 'traveler', accountStatus = 'active', name = 'Test User' } = {}) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name, email, passwordHash, emailVerified: true, role, accountStatus });
}

async function loginAgent(agent, email, password = 'password123') {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password });
}

async function loginAsAdmin(agent, email = 'admin@example.com') {
  await createUser({ email, role: 'admin' });
  await loginAgent(agent, email);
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

async function makeReview({ status = 'pending', destinationId, userEmail = 'author@example.com', rating = 4, moderation = null } = {}) {
  const dest = destinationId || (await makeDestination())._id;
  const author = await createUser({ email: userEmail, name: 'Review Author' });
  return Review.create({ userId: author._id, destinationId: dest, rating, status, moderation });
}

describe('Admin review moderation API (Phase 9D)', () => {
  beforeAll(async () => {
    await startTestDb();
    await User.init();
    await Destination.init();
    await Review.init();
    await Notification.init();
  }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('authorization', () => {
    it('rejects an anonymous list request', async () => {
      expect((await request(app).get('/api/v1/admin/reviews')).status).toBe(401);
    });

    it('rejects an anonymous detail request', async () => {
      expect((await request(app).get('/api/v1/admin/reviews/507f1f77bcf86cd799439011')).status).toBe(401);
    });

    it('rejects an anonymous publish/reject request', async () => {
      expect((await request(app).patch('/api/v1/admin/reviews/507f1f77bcf86cd799439011/status').send({ status: 'published' })).status).toBe(401);
    });

    it('rejects an anonymous delete request', async () => {
      expect((await request(app).delete('/api/v1/admin/reviews/507f1f77bcf86cd799439011')).status).toBe(401);
    });

    it('rejects a traveler on every admin review route', async () => {
      await createUser({ email: 'traveler@example.com' });
      const agent = request.agent(app);
      await loginAgent(agent, 'traveler@example.com');
      expect((await agent.get('/api/v1/admin/reviews')).status).toBe(403);
      expect((await agent.get('/api/v1/admin/reviews/507f1f77bcf86cd799439011')).status).toBe(403);
      expect((await agent.patch('/api/v1/admin/reviews/507f1f77bcf86cd799439011/status').send({ status: 'published' })).status).toBe(403);
      expect((await agent.delete('/api/v1/admin/reviews/507f1f77bcf86cd799439011')).status).toBe(403);
    });

    it('allows an administrator to use the endpoints', async () => {
      const review = await makeReview();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      expect((await agent.get('/api/v1/admin/reviews')).status).toBe(200);
      expect((await agent.get(`/api/v1/admin/reviews/${review._id}`)).status).toBe(200);
    });

    it('requires a valid CSRF token for publish/reject', async () => {
      const review = await makeReview();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).send({ status: 'published' });
      expect(res.status).toBe(403);
    });

    it('requires a valid CSRF token for delete', async () => {
      const review = await makeReview();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.delete(`/api/v1/admin/reviews/${review._id}`);
      expect(res.status).toBe(403);
    });

    it('rejects a suspended admin account on its next authenticated request', async () => {
      const review = await makeReview();
      const agent = request.agent(app);
      await loginAsAdmin(agent, 'admin@example.com');
      const admin = await User.findOne({ email: 'admin@example.com' });
      admin.accountStatus = 'suspended';
      await admin.save();
      const res = await agent.get(`/api/v1/admin/reviews/${review._id}`);
      expect(res.status).toBe(403);
    });
  });

  describe('GET /admin/reviews (list)', () => {
    it('defaults to pending reviews only', async () => {
      const dest = await makeDestination();
      await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'a@example.com' });
      await makeReview({ status: 'published', destinationId: dest._id, userEmail: 'b@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews');
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].status).toBe('pending');
    });

    it('filters by status=published', async () => {
      const dest = await makeDestination();
      await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'a@example.com' });
      await makeReview({ status: 'published', destinationId: dest._id, userEmail: 'b@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews?status=published');
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].status).toBe('published');
    });

    it('filters by status=rejected', async () => {
      const dest = await makeDestination();
      const admin = await createUser({ email: 'mod@example.com', role: 'admin' });
      await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'a@example.com' });
      await makeReview({
        status: 'rejected', destinationId: dest._id, userEmail: 'b@example.com',
        moderation: { moderatedByAdminId: admin._id, moderatedAt: new Date(), reason: 'spam' },
      });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews?status=rejected');
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].status).toBe('rejected');
    });

    it('status=all returns every status', async () => {
      const dest = await makeDestination();
      await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'a@example.com' });
      await makeReview({ status: 'published', destinationId: dest._id, userEmail: 'b@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews?status=all');
      expect(res.body.data.items).toHaveLength(2);
    });

    it('filters by destinationSlug', async () => {
      const destA = await makeDestination({ slug: 'skardu', name: 'Skardu' });
      const destB = await makeDestination({ slug: 'hunza', name: 'Hunza' });
      await makeReview({ status: 'pending', destinationId: destA._id, userEmail: 'a@example.com' });
      await makeReview({ status: 'pending', destinationId: destB._id, userEmail: 'b@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews?status=all&destinationSlug=skardu');
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].destination.slug).toBe('skardu');
    });

    it('returns an explicit empty result for an unknown destination slug', async () => {
      await makeReview();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews?status=all&destinationSlug=nowhere');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toEqual([]);
      expect(res.body.data.pagination.total).toBe(0);
    });

    it('paginates and enforces the maximum page size', async () => {
      const dest = await makeDestination();
      for (let i = 0; i < 3; i += 1) {
        await makeReview({ status: 'pending', destinationId: dest._id, userEmail: `u${i}@example.com` });
      }
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const page1 = await agent.get('/api/v1/admin/reviews?page=1&limit=2');
      expect(page1.body.data.items).toHaveLength(2);
      expect(page1.body.data.pagination.total).toBe(3);

      const tooBig = await agent.get('/api/v1/admin/reviews?limit=999');
      expect(tooBig.status).toBe(400);
    });

    it('rejects an invalid status value with the existing validation error format', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews?status=approved');
      expect(res.status).toBe(400);
    });

    it('orders newest first', async () => {
      const dest = await makeDestination();
      const first = await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'a@example.com' });
      await new Promise((resolve) => setTimeout(resolve, 5));
      const second = await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'b@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews?status=all');
      expect(res.body.data.items[0].id).toBe(second._id.toString());
      expect(res.body.data.items[1].id).toBe(first._id.toString());
    });

    it('excludes private author fields and exposes moderation only here', async () => {
      const dest = await makeDestination();
      const admin = await createUser({ email: 'mod@example.com', role: 'admin' });
      await Review.create({
        userId: (await createUser({ email: 'secret@example.com', name: 'Reviewer' }))._id,
        destinationId: dest._id, rating: 2, status: 'rejected',
        moderation: { moderatedByAdminId: admin._id, moderatedAt: new Date(), reason: 'Not relevant.' },
      });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews?status=rejected');
      const item = res.body.data.items[0];
      expect(item.author.name).toBe('Reviewer');
      expect(JSON.stringify(item)).not.toContain('secret@example.com');
      expect(item.moderation.reason).toBe('Not relevant.');
    });
  });

  describe('GET /admin/reviews/:id (detail)', () => {
    it('returns an existing pending review', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get(`/api/v1/admin/reviews/${review._id}`);
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('pending');
    });

    it('returns an existing published review', async () => {
      const review = await makeReview({ status: 'published' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get(`/api/v1/admin/reviews/${review._id}`);
      expect(res.body.data.status).toBe('published');
    });

    it('returns an existing rejected review with its reason', async () => {
      const admin = await createUser({ email: 'mod@example.com', role: 'admin' });
      const review = await makeReview({
        status: 'rejected',
        moderation: { moderatedByAdminId: admin._id, moderatedAt: new Date(), reason: 'spam' },
      });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get(`/api/v1/admin/reviews/${review._id}`);
      expect(res.body.data.moderation.reason).toBe('spam');
    });

    it('returns correct selected author and destination data', async () => {
      const dest = await makeDestination({ slug: 'naran', name: 'Naran' });
      const review = await makeReview({ destinationId: dest._id, userEmail: 'author@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get(`/api/v1/admin/reviews/${review._id}`);
      expect(res.body.data.author.name).toBe('Review Author');
      expect(res.body.data.destination).toEqual({ id: dest._id.toString(), name: 'Naran', slug: 'naran' });
    });

    it('handles a nonexistent review id', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews/507f1f77bcf86cd799439011');
      expect(res.status).toBe(404);
    });

    it('handles a malformed review id safely', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get('/api/v1/admin/reviews/not-an-id');
      expect(res.status).toBe(400);
    });

    it('never returns a password hash or other sensitive User field', async () => {
      const review = await makeReview();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const res = await agent.get(`/api/v1/admin/reviews/${review._id}`);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|verificationTokenHash|passwordResetTokenHash/);
    });
  });

  describe('PATCH /admin/reviews/:id/status (publish/reject)', () => {
    it('publishes a pending review', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('published');
    });

    it('rejects a pending review with a reason', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected', reason: 'Not a genuine description.' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('rejected');
      expect(res.body.data.moderation.reason).toBe('Not a genuine description.');
    });

    it('fails to reject without a reason', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected' });
      expect(res.status).toBe(400);
    });

    it('fails to reject with a whitespace-only reason', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected', reason: '    ' });
      expect(res.status).toBe(400);
    });

    it('fails when the reason exceeds 500 characters', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected', reason: 'x'.repeat(501) });
      expect(res.status).toBe(400);
    });

    it('rejects unknown body properties', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published', extra: 'nope' });
      expect(res.status).toBe(400);
    });

    it('rejects a client-supplied moderator identity and timestamp', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf)
        .send({ status: 'published', moderatedByAdminId: '507f1f77bcf86cd799439011', moderatedAt: '2000-01-01' });
      expect(res.status).toBe(400);
    });

    it('sets moderator identity from the authenticated session and a server-generated timestamp', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent, 'specific-admin@example.com');
      const admin = await User.findOne({ email: 'specific-admin@example.com' });
      const csrf = await getCsrf(agent);
      const before = Date.now();
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      const stored = await Review.findById(review._id);
      expect(stored.moderation.moderatedByAdminId.toString()).toBe(admin._id.toString());
      expect(stored.moderation.moderatedAt.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('clears the previous rejection reason on publication', async () => {
      const admin = await createUser({ email: 'mod@example.com', role: 'admin' });
      const review = await makeReview({
        status: 'rejected',
        moderation: { moderatedByAdminId: admin._id, moderatedAt: new Date(), reason: 'old reason' },
      });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      expect(res.body.data.moderation.reason).toBe('');
    });

    it('allows rejecting a published review', async () => {
      const review = await makeReview({ status: 'published' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected', reason: 'reconsidered' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('rejected');
    });

    it('allows publishing a rejected review', async () => {
      const admin = await createUser({ email: 'mod@example.com', role: 'admin' });
      const review = await makeReview({
        status: 'rejected',
        moderation: { moderatedByAdminId: admin._id, moderatedAt: new Date(), reason: 'old' },
      });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('published');
    });

    it('returns 409 for repeating the same status', async () => {
      const review = await makeReview({ status: 'published' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      expect(res.status).toBe(409);
    });

    it('returns a validation error for an invalid status', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'pending' });
      expect(res.status).toBe(400);
    });

    it('handles a missing review', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.patch('/api/v1/admin/reviews/507f1f77bcf86cd799439011/status').set('x-csrf-token', csrf).send({ status: 'published' });
      expect(res.status).toBe(404);
    });

    it('does not change stored state on a failed transition', async () => {
      const review = await makeReview({ status: 'published' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      const stored = await Review.findById(review._id);
      expect(stored.status).toBe('published');
      expect(stored.moderation).toBeNull();
    });
  });

  describe('audit logging', () => {
    it('records review.publish on successful publication, with correct resource/admin ids and metadata', async () => {
      const review = await makeReview({ status: 'pending', rating: 3 });
      const agent = request.agent(app);
      await loginAsAdmin(agent, 'audit-admin@example.com');
      const admin = await User.findOne({ email: 'audit-admin@example.com' });
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });

      const logs = await AuditLog.find({ action: 'review.publish' }).lean();
      expect(logs).toHaveLength(1);
      expect(logs[0].resourceId.toString()).toBe(review._id.toString());
      expect(logs[0].actorUserId.toString()).toBe(admin._id.toString());
      expect(logs[0].metadata.fromStatus).toBe('pending');
      expect(logs[0].metadata.toStatus).toBe('published');
      expect(logs[0].metadata.rating).toBe(3);
    });

    it('records review.reject on successful rejection', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected', reason: 'spam' });
      expect(await AuditLog.countDocuments({ action: 'review.reject' })).toBe(1);
    });

    it('records review.delete on successful deletion', async () => {
      const review = await makeReview();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.delete(`/api/v1/admin/reviews/${review._id}`).set('x-csrf-token', csrf);
      expect(await AuditLog.countDocuments({ action: 'review.delete' })).toBe(1);
    });

    it('creates no audit event for failed validation', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected' });
      expect(await AuditLog.countDocuments({ resourceType: 'Review' })).toBe(0);
    });

    it('creates no audit event for a missing review', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch('/api/v1/admin/reviews/507f1f77bcf86cd799439011/status').set('x-csrf-token', csrf).send({ status: 'published' });
      expect(await AuditLog.countDocuments({ resourceType: 'Review' })).toBe(0);
    });

    it('creates no audit event for an invalid transition', async () => {
      const review = await makeReview({ status: 'published' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      expect(await AuditLog.countDocuments({ resourceType: 'Review' })).toBe(0);
    });

    it('creates no audit event for an unauthorized request', async () => {
      const review = await makeReview({ status: 'pending' });
      await createUser({ email: 'traveler@example.com' });
      const agent = request.agent(app);
      await loginAgent(agent, 'traveler@example.com');
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      expect(await AuditLog.countDocuments({ resourceType: 'Review' })).toBe(0);
    });
  });

  describe('moderation notifications (Phase 9H)', () => {
    it('publishing a pending review creates exactly one review.published notification for its author', async () => {
      const dest = await makeDestination({ slug: 'skardu', name: 'Skardu' });
      const review = await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'author@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });

      const notifications = await Notification.find({ userId: review.userId }).lean();
      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe('review.published');
      expect(notifications[0].resourceType).toBe('Review');
      expect(notifications[0].resourceId.toString()).toBe(review._id.toString());
      expect(notifications[0].message).toContain('Skardu');
      expect(notifications[0].message.toLowerCase()).toContain('publicly visible');
    });

    it('rejecting a review creates exactly one review.rejected notification for its author, directing to My Reviews, without the reason', async () => {
      const dest = await makeDestination({ slug: 'skardu', name: 'Skardu' });
      const review = await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'author@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf)
        .send({ status: 'rejected', reason: 'Does not describe a genuine destination experience.' });

      const notifications = await Notification.find({ userId: review.userId }).lean();
      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe('review.rejected');
      expect(notifications[0].message).toContain('Skardu');
      expect(notifications[0].message).toMatch(/my reviews/i);
      expect(notifications[0].message).not.toContain('Does not describe a genuine destination experience.');

      // The real reason is still on the Review document itself, reachable
      // only through the authenticated customer API — never duplicated
      // into the notification.
      const stored = await Review.findById(review._id).lean();
      expect(stored.moderation.reason).toBe('Does not describe a genuine destination experience.');
    });

    it('only the review\'s own author receives the notification — not the admin, not another user', async () => {
      const dest = await makeDestination();
      const review = await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'author@example.com' });
      const otherUser = await createUser({ email: 'bystander@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent, 'moderator@example.com');
      const admin = await User.findOne({ email: 'moderator@example.com' });
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });

      expect(await Notification.countDocuments({ userId: review.userId })).toBe(1);
      expect(await Notification.countDocuments({ userId: admin._id })).toBe(0);
      expect(await Notification.countDocuments({ userId: otherUser._id })).toBe(0);
    });

    it('two different authors each receive a notification only for their own review', async () => {
      const dest = await makeDestination();
      const reviewA = await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'a@example.com' });
      const reviewB = await makeReview({ status: 'pending', destinationId: dest._id, userEmail: 'b@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      let csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${reviewA._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${reviewB._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected', reason: 'spam' });

      expect(await Notification.countDocuments({ userId: reviewA.userId })).toBe(1);
      expect(await Notification.countDocuments({ userId: reviewB.userId })).toBe(1);
      const notifA = await Notification.findOne({ userId: reviewA.userId });
      const notifB = await Notification.findOne({ userId: reviewB.userId });
      expect(notifA.type).toBe('review.published');
      expect(notifB.type).toBe('review.rejected');
    });

    it('creates no notification for an invalid transition', async () => {
      const review = await makeReview({ status: 'published' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      expect(await Notification.countDocuments({ resourceType: 'Review' })).toBe(0);
    });

    it('creates no notification for a repeated submission of the current status', async () => {
      const review = await makeReview({ status: 'rejected', moderation: { moderatedByAdminId: new mongoose.Types.ObjectId(), moderatedAt: new Date(), reason: 'old' } });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected', reason: 'old' });
      expect(await Notification.countDocuments({ resourceType: 'Review' })).toBe(0);
    });

    it('creates no notification for a missing review', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch('/api/v1/admin/reviews/507f1f77bcf86cd799439011/status').set('x-csrf-token', csrf).send({ status: 'published' });
      expect(await Notification.countDocuments({ resourceType: 'Review' })).toBe(0);
    });

    it('creates no notification for failed validation (missing rejection reason)', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected' });
      expect(await Notification.countDocuments({ resourceType: 'Review' })).toBe(0);
    });

    it('creates no notification for an unauthorized request', async () => {
      const review = await makeReview({ status: 'pending' });
      await createUser({ email: 'traveler@example.com' });
      const agent = request.agent(app);
      await loginAgent(agent, 'traveler@example.com');
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });
      expect(await Notification.countDocuments({ resourceType: 'Review' })).toBe(0);
    });

    it('creates no moderation notification when a review is deleted', async () => {
      const review = await makeReview();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.delete(`/api/v1/admin/reviews/${review._id}`).set('x-csrf-token', csrf);
      expect(await Notification.countDocuments({ resourceType: 'Review' })).toBe(0);
    });

    it('a published-to-rejected reversal generates a fresh review.rejected notification (not the earlier one)', async () => {
      const review = await makeReview({ status: 'published' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected', reason: 'reconsidered' });

      const notifications = await Notification.find({ userId: review.userId }).lean();
      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe('review.rejected');
    });

    it('a rejected-to-published reversal generates a fresh review.published notification', async () => {
      const review = await makeReview({
        status: 'rejected',
        moderation: { moderatedByAdminId: new mongoose.Types.ObjectId(), moderatedAt: new Date(), reason: 'old' },
      });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });

      const notifications = await Notification.find({ userId: review.userId }).lean();
      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe('review.published');
    });

    it('a notification-service failure never fails the moderation request, rolls back the status, or removes the audit event', async () => {
      const review = await makeReview({ status: 'pending' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const createSpy = vi.spyOn(Notification, 'create').mockRejectedValueOnce(new Error('simulated notification outage'));

      const res = await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('published');

      const stored = await Review.findById(review._id);
      expect(stored.status).toBe('published');

      expect(await AuditLog.countDocuments({ action: 'review.publish', resourceId: review._id })).toBe(1);
      expect(consoleErrorSpy).toHaveBeenCalled();

      createSpy.mockRestore();
      consoleErrorSpy.mockRestore();
    });
  });

  describe('DELETE /admin/reviews/:id', () => {
    it('deletes an existing review', async () => {
      const review = await makeReview();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.delete(`/api/v1/admin/reviews/${review._id}`).set('x-csrf-token', csrf);
      expect(res.status).toBe(200);
      expect(await Review.findById(review._id)).toBeNull();
    });

    it('returns the expected error for a missing review', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.delete('/api/v1/admin/reviews/507f1f77bcf86cd799439011').set('x-csrf-token', csrf);
      expect(res.status).toBe(404);
    });

    it('handles an invalid id safely', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.delete('/api/v1/admin/reviews/not-an-id').set('x-csrf-token', csrf);
      expect(res.status).toBe(400);
    });

    it('leaves the destination intact', async () => {
      const dest = await makeDestination();
      const review = await makeReview({ destinationId: dest._id });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.delete(`/api/v1/admin/reviews/${review._id}`).set('x-csrf-token', csrf);
      expect(await Destination.findById(dest._id)).not.toBeNull();
    });

    it('leaves other reviews intact', async () => {
      const dest = await makeDestination();
      const toDelete = await makeReview({ destinationId: dest._id, userEmail: 'delete-me@example.com' });
      const toKeep = await makeReview({ destinationId: dest._id, userEmail: 'keep-me@example.com' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.delete(`/api/v1/admin/reviews/${toDelete._id}`).set('x-csrf-token', csrf);
      expect(await Review.findById(toKeep._id)).not.toBeNull();
    });

    it('removes the review from the customer\'s /reviews/my list', async () => {
      const dest = await makeDestination();
      const author = await createUser({ email: 'author@example.com' });
      const review = await Review.create({ userId: author._id, destinationId: dest._id, rating: 4 });

      const adminAgent = request.agent(app);
      await loginAsAdmin(adminAgent);
      const csrf = await getCsrf(adminAgent);
      await adminAgent.delete(`/api/v1/admin/reviews/${review._id}`).set('x-csrf-token', csrf);

      const customerAgent = request.agent(app);
      await loginAgent(customerAgent, 'author@example.com');
      const res = await customerAgent.get('/api/v1/reviews/my');
      expect(res.body.data.items).toHaveLength(0);
    });

    it('removes a deleted published review\'s contribution to the public aggregate', async () => {
      const dest = await makeDestination();
      const review = await makeReview({ destinationId: dest._id, status: 'published', rating: 5 });

      let res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.summary.count).toBe(1);

      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.delete(`/api/v1/admin/reviews/${review._id}`).set('x-csrf-token', csrf);

      res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.summary.count).toBe(0);
    });
  });

  describe('customer API regression after admin moderation', () => {
    it('a review published by an admin becomes publicly visible and contributes to the aggregate', async () => {
      const dest = await makeDestination();
      const review = await makeReview({ destinationId: dest._id, status: 'pending', rating: 5 });

      let res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.items).toHaveLength(0);

      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'published' });

      res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.summary.count).toBe(1);
    });

    it('a review rejected by an admin disappears from public view and the aggregate', async () => {
      const dest = await makeDestination();
      const review = await makeReview({ destinationId: dest._id, status: 'published', rating: 5 });

      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected', reason: 'spam' });

      const res = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(res.body.data.items).toHaveLength(0);
      expect(res.body.data.summary.count).toBe(0);
    });

    it('the rejection reason reaches the author through /reviews/my but never the public endpoint', async () => {
      const dest = await makeDestination();
      const author = await createUser({ email: 'author@example.com' });
      const review = await Review.create({ userId: author._id, destinationId: dest._id, rating: 2 });

      const adminAgent = request.agent(app);
      await loginAsAdmin(adminAgent);
      const csrf = await getCsrf(adminAgent);
      await adminAgent.patch(`/api/v1/admin/reviews/${review._id}/status`).set('x-csrf-token', csrf).send({ status: 'rejected', reason: 'Not relevant.' });

      const publicRes = await request(app).get('/api/v1/reviews/destination/skardu');
      expect(JSON.stringify(publicRes.body)).not.toContain('Not relevant.');

      const customerAgent = request.agent(app);
      await loginAgent(customerAgent, 'author@example.com');
      const myRes = await customerAgent.get('/api/v1/reviews/my');
      expect(myRes.body.data.items[0].rejectionReason).toBe('Not relevant.');
    });

    it('a traveler still cannot publish or reject a review through the customer API', async () => {
      const review = await makeReview({ status: 'pending' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const agent = request.agent(app);
      await loginAgent(agent, 'traveler@example.com');
      const csrf = await getCsrf(agent);
      // The customer PATCH route only accepts rating/title/body, and is
      // scoped to the caller's own review — this traveler doesn't own it.
      const res = await agent.patch(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf).send({ rating: 1 });
      expect(res.status).toBe(404);
      expect((await Review.findById(review._id)).status).toBe('pending');
      expect(traveler).toBeTruthy();
    });

    it('cross-user ownership protections on the customer API remain intact', async () => {
      const dest = await makeDestination();
      const owner = await createUser({ email: 'owner@example.com' });
      const review = await Review.create({ userId: owner._id, destinationId: dest._id, rating: 3 });
      await createUser({ email: 'intruder@example.com' });

      const agent = request.agent(app);
      await loginAgent(agent, 'intruder@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.delete(`/api/v1/reviews/${review._id}`).set('x-csrf-token', csrf);
      expect(res.status).toBe(404);
      expect(await Review.findById(review._id)).not.toBeNull();
    });
  });
});
