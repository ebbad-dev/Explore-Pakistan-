import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Trip } from '../src/modules/trips/trip.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { Membership } from '../src/modules/memberships/membership.model.js';
import { Payment } from '../src/modules/memberships/payment.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';
import { getPaymentProvider, _resetPaymentProviderForTests } from '../src/services/payments/index.js';
import { getEmailProvider, _resetEmailProviderForTests } from '../src/services/email/index.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function createVerifiedUser({ email = 'traveler@example.com', password = 'password123', name = 'Traveler', role = 'traveler' } = {}) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name, email, passwordHash, emailVerified: true, role });
}

async function loginAgent(agent, email = 'traveler@example.com', password = 'password123') {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password });
}

describe('Memberships API (customer)', () => {
  beforeAll(async () => {
    await startTestDb();
    await User.init(); await Trip.init(); await Membership.init(); await Payment.init(); await Notification.init();
  }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => {
    await clearTestDb();
    _resetPaymentProviderForTests();
    _resetEmailProviderForTests();
  });

  describe('GET /memberships/me', () => {
    it('rejects an anonymous caller', async () => {
      expect((await request(app).get('/api/v1/memberships/me')).status).toBe(401);
    });

    it('reports the free Explorer plan for a signed-in user with no membership record', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);

      const res = await agent.get('/api/v1/memberships/me');
      expect(res.status).toBe(200);
      expect(res.body.data.plan.id).toBe('explorer');
      expect(res.body.data.membership).toBeNull();
    });
  });

  describe('POST /memberships/checkout', () => {
    it('rejects an anonymous caller', async () => {
      expect((await request(app).post('/api/v1/memberships/checkout').send({ planId: 'plus' })).status).toBe(401);
    });

    it('requires a CSRF token', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.post('/api/v1/memberships/checkout').send({ planId: 'plus' });
      expect(res.status).toBe(403);
    });

    it('rejects Explorer — it is free and has no checkout', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/memberships/checkout').set('x-csrf-token', csrf).send({ planId: 'explorer' });
      expect(res.status).toBe(400);
    });

    it('starts a checkout session via the (mock, dev/test-only) provider and never claims a real charge happened', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/memberships/checkout').set('x-csrf-token', csrf).send({ planId: 'plus' });
      expect(res.status).toBe(201);
      expect(res.body.data.checkoutUrl).toMatch(/^https:\/\/mock-payments\.invalid/);

      const payment = await Payment.findById(res.body.data.paymentId);
      expect(payment.status).toBe('pending');
      expect(payment.provider).toBe('mock');
      expect(payment.amount).toBe(1499);

      // No membership exists yet — starting checkout is never itself an
      // activation.
      expect(await Membership.countDocuments()).toBe(0);
    });

    it('replays the same Idempotency-Key as the original checkout, opening no second session', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const first = await agent.post('/api/v1/memberships/checkout').set('x-csrf-token', csrf).set('Idempotency-Key', 'key-1').send({ planId: 'plus' });
      const second = await agent.post('/api/v1/memberships/checkout').set('x-csrf-token', csrf).set('Idempotency-Key', 'key-1').send({ planId: 'plus' });
      expect(second.body.data.paymentId).toBe(first.body.data.paymentId);
      expect(await Payment.countDocuments()).toBe(1);
    });
  });

  describe('the full checkout -> webhook -> activation lifecycle', () => {
    it('activates the membership only after the provider reports success via webhook, never before', async () => {
      const user = await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const checkoutRes = await agent.post('/api/v1/memberships/checkout').set('x-csrf-token', csrf).send({ planId: 'trailblazer' });
      const { paymentId } = checkoutRes.body.data;
      const payment = await Payment.findById(paymentId);

      // Before the webhook: still pending, still Explorer.
      expect((await agent.get('/api/v1/memberships/me')).body.data.plan.id).toBe('explorer');

      // The provider's own server-to-server webhook call — no session,
      // no CSRF token, exactly as a real gateway's callback would arrive.
      const webhookRes = await request(app).post('/api/v1/memberships/webhook/mock').send({ orderRef: payment.orderRef, outcome: 'success' });
      expect(webhookRes.status).toBe(200);

      const afterRes = await agent.get('/api/v1/memberships/me');
      expect(afterRes.body.data.plan.id).toBe('trailblazer');
      expect(afterRes.body.data.membership.status).toBe('active');

      const updated = await Payment.findById(paymentId);
      expect(updated.status).toBe('completed');

      const sent = getEmailProvider()._sent;
      expect(sent.some((m) => m.to === user.email && /membership is active/.test(m.subject))).toBe(true);
    });

    it('a duplicate webhook delivery for an already-completed payment never stacks a second activation', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const checkoutRes = await agent.post('/api/v1/memberships/checkout').set('x-csrf-token', csrf).send({ planId: 'plus' });
      const payment = await Payment.findById(checkoutRes.body.data.paymentId);

      await request(app).post('/api/v1/memberships/webhook/mock').send({ orderRef: payment.orderRef, outcome: 'success' });
      const firstExpiry = (await Membership.findOne({})).expiresAt.getTime();

      await request(app).post('/api/v1/memberships/webhook/mock').send({ orderRef: payment.orderRef, outcome: 'success' });
      const memberships = await Membership.find({});
      expect(memberships).toHaveLength(1);
      // Re-delivering the same completed event must not push the expiry
      // further out a second time.
      expect(memberships[0].expiresAt.getTime()).toBeCloseTo(firstExpiry, -2);
    });

    it('a failed-payment webhook never activates a membership', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const checkoutRes = await agent.post('/api/v1/memberships/checkout').set('x-csrf-token', csrf).send({ planId: 'plus' });
      const payment = await Payment.findById(checkoutRes.body.data.paymentId);

      await request(app).post('/api/v1/memberships/webhook/mock').send({ orderRef: payment.orderRef, outcome: 'fail' });
      expect(await Membership.countDocuments()).toBe(0);
      expect((await Payment.findById(payment._id)).status).toBe('failed');
    });

    it('a webhook the provider itself has no record of fails verification rather than being accepted blindly', async () => {
      const res = await request(app).post('/api/v1/memberships/webhook/mock').send({ orderRef: 'never-existed', outcome: 'success' });
      expect(res.status).toBe(400);
      expect(await Payment.countDocuments()).toBe(0);
    });

    it('a webhook the provider validates, but for an order this system has no Payment for, is acknowledged without side effects', async () => {
      // Simulates a provider test-event for an order that exists on the
      // provider's side (so parseWebhookEvent succeeds) but was never
      // recorded here — e.g. a stray dashboard test ping.
      const provider = getPaymentProvider();
      await provider.createCheckoutSession({ orderRef: 'orphan-order', amount: 1499, currency: 'PKR' });
      const res = await request(app).post('/api/v1/memberships/webhook/mock').send({ orderRef: 'orphan-order', outcome: 'success' });
      expect(res.status).toBe(200);
      expect(await Payment.countDocuments()).toBe(0);
    });
  });

  describe('explicit server-to-server verification (POST /memberships/payments/:id/verify)', () => {
    it('lets the return page actively ask the provider rather than only waiting for a webhook', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const checkoutRes = await agent.post('/api/v1/memberships/checkout').set('x-csrf-token', csrf).send({ planId: 'plus' });
      const payment = await Payment.findById(checkoutRes.body.data.paymentId);

      // Drive the mock provider's internal session to "completed" the
      // way a real provider's own dashboard action would, without going
      // through the webhook route at all.
      getPaymentProvider()._setOutcomeForTests(payment.orderRef, 'completed');

      const verifyRes = await agent.post(`/api/v1/memberships/payments/${payment._id}/verify`).set('x-csrf-token', csrf).send({});
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.status).toBe('completed');
      expect(await Membership.countDocuments({ userId: (await User.findOne({})).id })).toBe(1);
    });
  });

  describe('GET /memberships/payments/:id — isolation', () => {
    it('never lets one account see another account’s payment', async () => {
      const owner = await createVerifiedUser({ email: 'owner@example.com' });
      const other = await createVerifiedUser({ email: 'other@example.com' });
      const payment = await Payment.create({
        userId: owner._id, planId: 'plus', provider: 'mock', amount: 1499, currency: 'PKR', orderRef: 'EP-MEM-TEST-1',
      });

      const agent = request.agent(app);
      await loginAgent(agent, 'other@example.com');
      const res = await agent.get(`/api/v1/memberships/payments/${payment._id}`);
      expect(res.status).toBe(404);
    });
  });

  describe('trip limit enforcement (server-authoritative)', () => {
    async function makeDestination() {
      return Destination.create({ slug: 'hunza-valley-test', name: 'Hunza Valley' });
    }

    it('rejects a 4th trip on the free Explorer plan', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      for (let i = 0; i < 3; i += 1) {
        const res = await agent.post('/api/v1/trips').set('x-csrf-token', csrf).send({ title: `Trip ${i}` });
        expect(res.status).toBe(201);
      }
      const fourth = await agent.post('/api/v1/trips').set('x-csrf-token', csrf).send({ title: 'Trip 4' });
      expect(fourth.status).toBe(403);
    });

    it('allows unlimited trips once a paid membership is actually active — never before', async () => {
      const user = await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      for (let i = 0; i < 3; i += 1) {
        await agent.post('/api/v1/trips').set('x-csrf-token', csrf).send({ title: `Trip ${i}` });
      }
      expect((await agent.post('/api/v1/trips').set('x-csrf-token', csrf).send({ title: 'Trip 4' })).status).toBe(403);

      await Membership.create({ userId: user._id, planId: 'plus', status: 'active', startedAt: new Date(), expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 365) });

      expect((await agent.post('/api/v1/trips').set('x-csrf-token', csrf).send({ title: 'Trip 4' })).status).toBe(201);
    });

    it('an expired paid membership reverts enforcement to the free limit', async () => {
      const user = await createVerifiedUser();
      await Membership.create({ userId: user._id, planId: 'plus', status: 'active', startedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 400), expiresAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 35) });

      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      for (let i = 0; i < 3; i += 1) {
        await agent.post('/api/v1/trips').set('x-csrf-token', csrf).send({ title: `Trip ${i}` });
      }
      expect((await agent.post('/api/v1/trips').set('x-csrf-token', csrf).send({ title: 'Trip 4' })).status).toBe(403);
    });
  });
});
