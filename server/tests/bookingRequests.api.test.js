import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Package } from '../src/modules/packages/package.model.js';
import { BookingRequest } from '../src/modules/booking-requests/bookingRequest.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';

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

async function makePackage(overrides = {}) {
  return Package.create({
    slug: 'hunza-trek', title: 'Hunza Valley Trek', destinationSlugs: ['hunza'],
    operator: { name: 'Real Operator', sourceUrl: 'https://real-operator.example.com' },
    priceVerifiedAt: new Date('2026-01-01'), priceAmount: 75000,
    durationLabel: '6 days', duration: { minDays: 5, maxDays: 6 },
    ...overrides,
  });
}

function validInquiry(overrides = {}) {
  return {
    packageSlug: 'hunza-trek', startDate: '2026-07-01', endDate: '2026-07-06',
    travelerCount: 2, preferredContactMethod: 'email',
    ...overrides,
  };
}

describe('Booking requests API (customer)', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Package.init(); await BookingRequest.init(); await Notification.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('authentication', () => {
    it('rejects every route for an anonymous caller', async () => {
      expect((await request(app).post('/api/v1/booking-requests').send(validInquiry())).status).toBe(401);
      expect((await request(app).get('/api/v1/booking-requests/my')).status).toBe(401);
      expect((await request(app).get('/api/v1/booking-requests/507f1f77bcf86cd799439011')).status).toBe(401);
      expect((await request(app).post('/api/v1/booking-requests/507f1f77bcf86cd799439011/cancel').send({})).status).toBe(401);
    });
  });

  describe('POST /booking-requests', () => {
    it('creates an inquiry, snapshotting the package server-side and using the session identity, not the body', async () => {
      await createVerifiedUser({ email: 'traveler@example.com', name: 'Real Traveler' });
      await makePackage();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());
      expect(res.status).toBe(201);
      expect(res.body.data.requestNumber).toMatch(/^EP-\d{8}-[0-9A-F]{6}$/);
      expect(res.body.data.status).toBe('pending');
      expect(res.body.data.customerName).toBe('Real Traveler');
      expect(res.body.data.customerEmail).toBe('traveler@example.com');
      expect(res.body.data.packageSnapshot.title).toBe('Hunza Valley Trek');
      expect(res.body.data.packageSnapshot.priceAmount).toBe(75000);
      expect(res.body.data.statusHistory).toHaveLength(1);
      expect(res.body.data.adminNotes).toBeUndefined();

      expect(await AuditLog.countDocuments({ action: 'booking.create' })).toBe(1);
      expect(await Notification.countDocuments({ type: 'booking.received' })).toBe(1);
    });

    it('rejects an attempt to inject userId, status, price or operator fields', async () => {
      await createVerifiedUser();
      await makePackage();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf)
        .send({ ...validInquiry(), status: 'confirmed', priceAmount: 1, userId: 'x', operatorName: 'Fake Operator' });
      expect(res.status).toBe(400);
    });

    it('resolves the package server-side even if the client sends a different implied price', async () => {
      await createVerifiedUser();
      await makePackage({ priceAmount: 75000 });
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      // priceAmount isn't even an accepted field (see above), but confirm the
      // snapshot always reflects the real, current package regardless.
      const res = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());
      expect(res.body.data.packageSnapshot.priceAmount).toBe(75000);
    });

    it('rejects an unpublished package and an unavailable one', async () => {
      await createVerifiedUser();
      await makePackage({ slug: 'unpublished-pkg', isPublished: false });
      await makePackage({ slug: 'unavailable-pkg', availabilityStatus: 'unavailable' });
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      expect((await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry({ packageSlug: 'unpublished-pkg' }))).status).toBe(404);
      expect((await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry({ packageSlug: 'unavailable-pkg' }))).status).toBe(400);
    });

    it('rejects an end date before the start date and an invalid traveler count', async () => {
      await createVerifiedUser();
      await makePackage();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      expect((await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry({ startDate: '2026-07-10', endDate: '2026-07-05' }))).status).toBe(400);
      expect((await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry({ travelerCount: 0 }))).status).toBe(400);
    });

    it('requires a phone number when the preferred contact method is phone or whatsapp', async () => {
      await createVerifiedUser();
      await makePackage();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry({ preferredContactMethod: 'phone' }));
      expect(res.status).toBe(400);

      const ok = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry({ preferredContactMethod: 'phone', customerPhone: '+923001234567' }));
      expect(ok.status).toBe(201);
    });

    it('requires CSRF', async () => {
      await createVerifiedUser();
      await makePackage();
      const agent = request.agent(app);
      await loginAgent(agent);
      expect((await agent.post('/api/v1/booking-requests').send(validInquiry())).status).toBe(403);
    });

    describe('idempotency', () => {
      it('returns the original request on a replayed Idempotency-Key, creating nothing new', async () => {
        await createVerifiedUser();
        await makePackage();
        const agent = request.agent(app);
        await loginAgent(agent);
        const csrf = await getCsrf(agent);

        const first = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).set('Idempotency-Key', 'client-key-1').send(validInquiry());
        expect(first.status).toBe(201);

        const replay = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).set('Idempotency-Key', 'client-key-1').send(validInquiry());
        expect(replay.status).toBe(200);
        expect(replay.body.data.requestNumber).toBe(first.body.data.requestNumber);

        expect(await BookingRequest.countDocuments({})).toBe(1);
        expect(await AuditLog.countDocuments({ action: 'booking.create' })).toBe(1);
      });

      it('creates a new request when a different key is used', async () => {
        await createVerifiedUser();
        await makePackage();
        const agent = request.agent(app);
        await loginAgent(agent);
        let csrf = await getCsrf(agent);
        await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).set('Idempotency-Key', 'key-a').send(validInquiry());

        csrf = await getCsrf(agent);
        await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).set('Idempotency-Key', 'key-b').send(validInquiry());

        expect(await BookingRequest.countDocuments({})).toBe(2);
      });

      it('rejects a malformed Idempotency-Key header', async () => {
        await createVerifiedUser();
        await makePackage();
        const agent = request.agent(app);
        await loginAgent(agent);
        const csrf = await getCsrf(agent);
        const res = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).set('Idempotency-Key', 'has a space!').send(validInquiry());
        expect(res.status).toBe(400);
      });
    });
  });

  describe('GET /booking-requests/my', () => {
    it('lists only the current user\'s requests, newest first, without admin notes', async () => {
      await createVerifiedUser({ email: 'a@example.com' });
      await createVerifiedUser({ email: 'b@example.com' });
      await makePackage();

      const agentA = request.agent(app);
      await loginAgent(agentA, 'a@example.com');
      let csrf = await getCsrf(agentA);
      await agentA.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());

      const agentB = request.agent(app);
      await loginAgent(agentB, 'b@example.com');
      csrf = await getCsrf(agentB);
      await agentB.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());

      const res = await agentA.get('/api/v1/booking-requests/my');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].adminNotes).toBeUndefined();
    });
  });

  describe('GET /booking-requests/:id', () => {
    it('returns 404 for another user\'s request, identical to a nonexistent one', async () => {
      await createVerifiedUser({ email: 'a@example.com' });
      await createVerifiedUser({ email: 'b@example.com' });
      await makePackage();

      const agentA = request.agent(app);
      await loginAgent(agentA, 'a@example.com');
      const csrf = await getCsrf(agentA);
      const created = await agentA.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());
      const id = created.body.data._id;

      const agentB = request.agent(app);
      await loginAgent(agentB, 'b@example.com');
      const otherUsers = await agentB.get(`/api/v1/booking-requests/${id}`);
      const nonexistent = await agentB.get('/api/v1/booking-requests/507f1f77bcf86cd799439011');
      expect(otherUsers.status).toBe(404);
      expect(nonexistent.status).toBe(404);
      expect(otherUsers.body.message).toBe(nonexistent.body.message);

      const owner = await agentA.get(`/api/v1/booking-requests/${id}`);
      expect(owner.status).toBe(200);
    });

    it('rejects a malformed id', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      expect((await agent.get('/api/v1/booking-requests/not-an-id')).status).toBe(400);
    });
  });

  describe('POST /booking-requests/:id/cancel', () => {
    it('cancels an eligible request and records it in status history', async () => {
      await createVerifiedUser();
      await makePackage();
      const agent = request.agent(app);
      await loginAgent(agent);
      let csrf = await getCsrf(agent);
      const created = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());
      const id = created.body.data._id;

      csrf = await getCsrf(agent);
      const res = await agent.post(`/api/v1/booking-requests/${id}/cancel`).set('x-csrf-token', csrf).send({ reason: 'Changed plans.' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('cancelled');
      expect(res.body.data.statusHistory).toHaveLength(2);
      expect(res.body.data.statusHistory[1].message).toBe('Changed plans.');
      expect(await AuditLog.countDocuments({ action: 'booking.cancel' })).toBe(1);
      expect(await Notification.countDocuments({ type: 'booking.cancelled' })).toBe(1);
    });

    it('refuses to cancel an already-terminal request', async () => {
      await createVerifiedUser();
      await makePackage();
      const agent = request.agent(app);
      await loginAgent(agent);
      let csrf = await getCsrf(agent);
      const created = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());
      const id = created.body.data._id;
      csrf = await getCsrf(agent);
      await agent.post(`/api/v1/booking-requests/${id}/cancel`).set('x-csrf-token', csrf).send({});

      csrf = await getCsrf(agent);
      const second = await agent.post(`/api/v1/booking-requests/${id}/cancel`).set('x-csrf-token', csrf).send({});
      expect(second.status).toBe(409);
    });

    it('cannot cancel another user\'s request', async () => {
      await createVerifiedUser({ email: 'a@example.com' });
      await createVerifiedUser({ email: 'b@example.com' });
      await makePackage();
      const agentA = request.agent(app);
      await loginAgent(agentA, 'a@example.com');
      const csrf = await getCsrf(agentA);
      const created = await agentA.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());
      const id = created.body.data._id;

      const agentB = request.agent(app);
      await loginAgent(agentB, 'b@example.com');
      const csrfB = await getCsrf(agentB);
      const res = await agentB.post(`/api/v1/booking-requests/${id}/cancel`).set('x-csrf-token', csrfB).send({});
      expect(res.status).toBe(404);
    });

    it('requires CSRF', async () => {
      await createVerifiedUser();
      await makePackage();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const created = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());
      const id = created.body.data._id;
      expect((await agent.post(`/api/v1/booking-requests/${id}/cancel`).send({})).status).toBe(403);
    });
  });
});
