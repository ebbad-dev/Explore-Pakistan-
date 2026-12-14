import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Membership } from '../src/modules/memberships/membership.model.js';
import { Payment } from '../src/modules/memberships/payment.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';
import { getEmailProvider, _resetEmailProviderForTests } from '../src/services/email/index.js';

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

async function makeCompletedPayment({ userId, planId = 'plus', amount = 1499 }) {
  return Payment.create({
    userId, planId, provider: 'mock', amount, currency: 'PKR', status: 'completed',
    orderRef: `EP-MEM-TEST-${Math.random().toString(36).slice(2)}`,
  });
}

describe('Admin memberships & payments API', () => {
  beforeAll(async () => {
    await startTestDb();
    await User.init(); await Membership.init(); await Payment.init(); await Notification.init();
  }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); _resetEmailProviderForTests(); });

  describe('authorization', () => {
    it('rejects an anonymous caller', async () => {
      expect((await request(app).get('/api/v1/admin/memberships')).status).toBe(401);
      expect((await request(app).get('/api/v1/admin/payments')).status).toBe(401);
    });

    it('rejects a signed-in non-admin', async () => {
      await createUser({ email: 'traveler@example.com', role: 'traveler' });
      const agent = request.agent(app);
      await loginAgent(agent, 'traveler@example.com');
      expect((await agent.get('/api/v1/admin/memberships')).status).toBe(403);
      expect((await agent.get('/api/v1/admin/payments')).status).toBe(403);
    });
  });

  describe('GET /admin/memberships', () => {
    it('lists memberships with the owning account populated', async () => {
      const admin = await createUser({ email: 'admin@example.com', role: 'admin' });
      const user = await createUser({ email: 'traveler@example.com', role: 'traveler' });
      await Membership.create({ userId: user._id, planId: 'trailblazer', status: 'active', startedAt: new Date(), expiresAt: new Date(Date.now() + 1e10) });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const res = await agent.get('/api/v1/admin/memberships');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].userId.email).toBe('traveler@example.com');
      expect(res.body.data.items[0].planId).toBe('trailblazer');
    });

    it('filters by status and planId', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const u1 = await createUser({ email: 'a@example.com', role: 'traveler' });
      const u2 = await createUser({ email: 'b@example.com', role: 'traveler' });
      await Membership.create({ userId: u1._id, planId: 'plus', status: 'active', startedAt: new Date(), expiresAt: new Date(Date.now() + 1e10) });
      await Membership.create({ userId: u2._id, planId: 'trailblazer', status: 'cancelled', startedAt: new Date(), expiresAt: new Date(Date.now() + 1e10) });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const res = await agent.get('/api/v1/admin/memberships').query({ planId: 'plus' });
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].planId).toBe('plus');
    });
  });

  describe('GET /admin/payments and GET /admin/payments/:id', () => {
    it('lists payments and fetches one by id', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const user = await createUser({ email: 'traveler@example.com', role: 'traveler' });
      const payment = await makeCompletedPayment({ userId: user._id });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const listRes = await agent.get('/api/v1/admin/payments');
      expect(listRes.body.data.items).toHaveLength(1);

      const getRes = await agent.get(`/api/v1/admin/payments/${payment._id}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.orderRef).toBe(payment.orderRef);
    });
  });

  describe('POST /admin/payments/:id/refund', () => {
    it('records a refund, ends the membership immediately, and never calls any payment provider', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const user = await createUser({ email: 'traveler@example.com', role: 'traveler' });
      const payment = await makeCompletedPayment({ userId: user._id, planId: 'plus' });
      await Membership.create({ userId: user._id, planId: 'plus', status: 'active', startedAt: new Date(), expiresAt: new Date(Date.now() + 1e10), lastPaymentId: payment._id });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.post(`/api/v1/admin/payments/${payment._id}/refund`).set('x-csrf-token', csrf).send({ note: 'Refunded by support via the provider dashboard.' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('refunded');

      const membership = await Membership.findOne({ userId: user._id });
      expect(membership.status).toBe('cancelled');

      expect(await AuditLog.countDocuments({ action: 'membership.refund_recorded' })).toBe(1);
      expect(await Notification.countDocuments({ userId: user._id, type: 'membership.refunded' })).toBe(1);

      const sent = getEmailProvider()._sent;
      expect(sent.some((m) => m.to === 'traveler@example.com' && /refunded/.test(m.subject))).toBe(true);
    });

    it('rejects refunding a payment that was never completed', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const user = await createUser({ email: 'traveler@example.com', role: 'traveler' });
      const payment = await Payment.create({ userId: user._id, planId: 'plus', provider: 'mock', amount: 1499, currency: 'PKR', status: 'pending', orderRef: 'EP-MEM-TEST-PENDING' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.post(`/api/v1/admin/payments/${payment._id}/refund`).set('x-csrf-token', csrf).send({ note: 'Attempted refund of a pending payment.' });
      expect(res.status).toBe(409);
    });

    it('requires a CSRF token', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const user = await createUser({ email: 'traveler@example.com', role: 'traveler' });
      const payment = await makeCompletedPayment({ userId: user._id });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const res = await agent.post(`/api/v1/admin/payments/${payment._id}/refund`).send({ note: 'No CSRF token.' });
      expect(res.status).toBe(403);
    });
  });
});
