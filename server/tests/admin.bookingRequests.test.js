import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import mongoose from 'mongoose';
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

async function createUser({ email, role = 'traveler', name = 'User' }) {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  return User.create({ name, email, passwordHash, emailVerified: true, role });
}

async function loginAgent(agent, email, password = 'password123') {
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

async function createRequest({ userId, status = 'pending', overrides = {} }) {
  return BookingRequest.create({
    userId,
    requestNumber: `EP-20260101-${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
    packageId: new mongoose.Types.ObjectId(),
    packageSnapshot: {
      slug: 'hunza-trek', title: 'Hunza Valley Trek', operatorName: 'Real Operator',
      operatorSourceUrl: 'https://real-operator.example.com', destinationSlugs: ['hunza'],
      durationLabel: '6 days', priceAmount: 75000, currency: 'PKR',
      priceBasis: 'not-stated', priceQualifier: 'starting-from', priceVerifiedAt: new Date('2026-01-01'),
    },
    startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2,
    customerName: 'Traveler One', customerEmail: 'traveler@example.com',
    preferredContactMethod: 'email',
    status,
    statusHistory: [{ fromStatus: null, toStatus: 'pending', message: 'Inquiry received.', actorRole: 'customer', actorUserId: userId }],
    ...overrides,
  });
}

describe('Admin booking-request management', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Package.init(); await BookingRequest.init(); await Notification.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('authorization', () => {
    it('rejects unauthenticated and non-admin callers', async () => {
      expect((await request(app).get('/api/v1/admin/booking-requests')).status).toBe(401);

      await createUser({ email: 'traveler@example.com', role: 'traveler' });
      const agent = request.agent(app);
      await loginAgent(agent, 'traveler@example.com');
      expect((await agent.get('/api/v1/admin/booking-requests')).status).toBe(403);
    });
  });

  describe('GET /admin/booking-requests', () => {
    it('filters by status, package slug and a request-number/customer search', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      await makePackage();
      const pending = await createRequest({ userId: traveler._id, status: 'pending' });
      await createRequest({ userId: traveler._id, status: 'confirmed' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');

      const byStatus = await agent.get('/api/v1/admin/booking-requests').query({ status: 'confirmed' });
      expect(byStatus.body.data.items).toHaveLength(1);

      const bySlug = await agent.get('/api/v1/admin/booking-requests').query({ packageSlug: 'hunza-trek' });
      expect(bySlug.body.data.items).toHaveLength(2);

      const byQuery = await agent.get('/api/v1/admin/booking-requests').query({ q: pending.requestNumber });
      expect(byQuery.body.data.items).toHaveLength(1);
      expect(byQuery.body.data.items[0].requestNumber).toBe(pending.requestNumber);
    });
  });

  describe('GET /admin/booking-requests/:id', () => {
    it('returns the full detail including private admin notes', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const req = await createRequest({
        userId: traveler._id,
        overrides: { adminNotes: [{ adminUserId: traveler._id, note: 'Internal note.' }] },
      });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const res = await agent.get(`/api/v1/admin/booking-requests/${req._id}`);
      expect(res.status).toBe(200);
      expect(res.body.data.adminNotes).toHaveLength(1);
      expect(res.body.data.adminNotes[0].note).toBe('Internal note.');
    });

    it('404s for a nonexistent id, 400 for a malformed one', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      expect((await agent.get('/api/v1/admin/booking-requests/507f1f77bcf86cd799439011')).status).toBe(404);
      expect((await agent.get('/api/v1/admin/booking-requests/not-an-id')).status).toBe(400);
    });
  });

  describe('PATCH /admin/booking-requests/:id/status', () => {
    it('performs a valid transition and logs it with a customer-visible message', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const req = await createRequest({ userId: traveler._id, status: 'pending' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/booking-requests/${req._id}/status`).set('x-csrf-token', csrf)
        .send({ status: 'under_review', message: 'We are reviewing your request.' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('under_review');
      expect(res.body.data.statusHistory).toHaveLength(2);
      expect(res.body.data.statusHistory[1].message).toBe('We are reviewing your request.');
      expect(await AuditLog.countDocuments({ action: 'booking.status-change' })).toBe(1);
      expect(await Notification.countDocuments({ type: 'booking.under_review', userId: traveler._id })).toBe(1);
    });

    it('rejects an invalid transition', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const req = await createRequest({ userId: traveler._id, status: 'pending' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      // pending cannot go straight to confirmed.
      const res = await agent.patch(`/api/v1/admin/booking-requests/${req._id}/status`).set('x-csrf-token', csrf)
        .send({ status: 'confirmed', message: 'Confirmed!', confirmation: { method: 'operator-email', confirmedAt: '2026-06-01T00:00:00.000Z' } });
      expect(res.status).toBe(409);
    });

    it('requires genuine confirmation details to mark a request confirmed, and records them', async () => {
      const admin = await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const req = await createRequest({ userId: traveler._id, status: 'operator_contacted' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      let csrf = await getCsrf(agent);

      const missing = await agent.patch(`/api/v1/admin/booking-requests/${req._id}/status`).set('x-csrf-token', csrf)
        .send({ status: 'confirmed', message: 'Confirmed!' });
      expect(missing.status).toBe(400);

      csrf = await getCsrf(agent);
      const withConfirmation = await agent.patch(`/api/v1/admin/booking-requests/${req._id}/status`).set('x-csrf-token', csrf)
        .send({
          status: 'confirmed', message: 'Operator confirmed your booking.',
          confirmation: { method: 'operator-email', reference: 'OP-REF-1', confirmedAt: '2026-06-01T00:00:00.000Z', internalExplanation: 'Operator replied by email.' },
        });
      expect(withConfirmation.status).toBe(200);
      expect(withConfirmation.body.data.status).toBe('confirmed');
      expect(withConfirmation.body.data.confirmation.method).toBe('operator-email');
      expect(withConfirmation.body.data.confirmation.recordedByAdminId).toBe(String(admin._id));
      expect(withConfirmation.body.data.confirmation).toEqual({
        method: 'operator-email', reference: 'OP-REF-1', confirmedAt: '2026-06-01T00:00:00.000Z',
        internalExplanation: 'Operator replied by email.', recordedByAdminId: String(admin._id),
      });
      const detail = await agent.get(`/api/v1/admin/booking-requests/${req._id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.data.confirmation).toEqual(withConfirmation.body.data.confirmation);
      expect(detail.body.data.statusHistory.at(-1).actorUserId).toBe(String(admin._id));
      expect(await AuditLog.countDocuments({ action: 'booking.confirm' })).toBe(1);
    });

    it('requires an explicit acknowledgement to cancel an already-confirmed request', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const req = await createRequest({ userId: traveler._id, status: 'confirmed' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      let csrf = await getCsrf(agent);

      const missingAck = await agent.patch(`/api/v1/admin/booking-requests/${req._id}/status`).set('x-csrf-token', csrf)
        .send({ status: 'cancelled', message: 'Operator cancelled.' });
      expect(missingAck.status).toBe(400);

      csrf = await getCsrf(agent);
      const withAck = await agent.patch(`/api/v1/admin/booking-requests/${req._id}/status`).set('x-csrf-token', csrf)
        .send({ status: 'cancelled', message: 'Operator cancelled.', operatorCancellationConfirmed: true });
      expect(withAck.status).toBe(200);
      expect(await AuditLog.countDocuments({ action: 'booking.admin-cancel' })).toBe(1);
    });

    it('requires CSRF', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const req = await createRequest({ userId: traveler._id });
      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      expect((await agent.patch(`/api/v1/admin/booking-requests/${req._id}/status`).send({ status: 'under_review', message: 'x' })).status).toBe(403);
    });
  });

  describe('POST /admin/booking-requests/:id/notes', () => {
    it('adds a private note and logs it', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const req = await createRequest({ userId: traveler._id });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      const res = await agent.post(`/api/v1/admin/booking-requests/${req._id}/notes`).set('x-csrf-token', csrf).send({ note: 'Called operator, left voicemail.' });
      expect(res.status).toBe(201);
      expect(res.body.data.adminNotes).toHaveLength(1);
      expect(await AuditLog.countDocuments({ action: 'booking.note-added' })).toBe(1);
    });

    it('rejects an empty note and requires CSRF', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const req = await createRequest({ userId: traveler._id });
      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      expect((await agent.post(`/api/v1/admin/booking-requests/${req._id}/notes`).set('x-csrf-token', csrf).send({ note: '' })).status).toBe(400);
      expect((await agent.post(`/api/v1/admin/booking-requests/${req._id}/notes`).send({ note: 'x' })).status).toBe(403);
    });
  });
});
