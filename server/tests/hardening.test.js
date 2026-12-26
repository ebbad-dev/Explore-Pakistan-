import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { accountAddress, clientAddress } from '../src/middleware/clientAddress.js';
import { User } from '../src/modules/users/user.model.js';
import { Package } from '../src/modules/packages/package.model.js';
import { BookingRequest } from '../src/modules/booking-requests/bookingRequest.model.js';
import { Membership } from '../src/modules/memberships/membership.model.js';
import { Payment } from '../src/modules/memberships/payment.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';

const app = createApp();

async function login(email = 'traveler@example.com', role = 'traveler') {
  await User.create({ name: 'Traveler', email, role, emailVerified: true, passwordHash: await argon2.hash('password123') });
  const agent = request.agent(app);
  const token = async () => (await agent.get('/api/v1/auth/csrf-token')).body.data.csrfToken;
  const first = await token(); // before the request is built, so its cookies are sent
  await agent.post('/api/v1/auth/login').set('x-csrf-token', first).send({ email, password: 'password123' });
  return { agent, csrf: await token() };
}

describe('requests that arrive together or twice', () => {
  beforeAll(async () => { await startTestDb(); await Promise.all([User.init(), BookingRequest.init(), Payment.init(), Membership.init()]); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('answers a double-clicked inquiry with the same inquiry, not an error', async () => {
    await Package.create({
      slug: 'hunza-trek', title: 'Hunza Valley Trek', destinationSlugs: ['hunza'], operator: { name: 'Real Operator', sourceUrl: 'https://real-operator.example.com' },
      priceVerifiedAt: new Date('2026-01-01'), priceAmount: 75000, durationLabel: '6 days', duration: { minDays: 5, maxDays: 6 },
    });
    const { agent, csrf } = await login();
    const send = () => agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).set('Idempotency-Key', 'one-click')
      .send({ packageSlug: 'hunza-trek', startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, preferredContactMethod: 'email' });
    const replies = await Promise.all([send(), send(), send(), send()]);
    expect(replies.map((r) => r.status).every((s) => s === 200 || s === 201)).toBe(true);
    expect(new Set(replies.map((r) => r.body.data._id)).size).toBe(1);
    expect(await BookingRequest.countDocuments()).toBe(1);
  });

  it('activates a membership once when the same payment is reported several times at once', async () => {
    const { agent, csrf } = await login();
    const { body } = await agent.post('/api/v1/memberships/checkout').set('x-csrf-token', csrf).send({ planId: 'plus' });
    const { orderRef } = await Payment.findById(body.data.paymentId);
    const hook = () => request(app).post('/api/v1/memberships/webhook/mock').send({ orderRef, outcome: 'success' });
    const replies = await Promise.all([hook(), hook(), hook()]);
    expect(replies.every((r) => r.status === 200)).toBe(true);
    expect(await AuditLog.countDocuments({ action: 'membership.activated' })).toBe(1);
    expect((await Payment.findById(body.data.paymentId)).status).toBe('completed');
  });

  it('keeps a refunded membership off when the provider repeats its success message', async () => {
    const { agent, csrf } = await login();
    const { body } = await agent.post('/api/v1/memberships/checkout').set('x-csrf-token', csrf).send({ planId: 'plus' });
    const { orderRef } = await Payment.findById(body.data.paymentId);
    const hook = () => request(app).post('/api/v1/memberships/webhook/mock').send({ orderRef, outcome: 'success' });
    await hook();
    const admin = await login('admin@example.com', 'admin');
    const refund = await admin.agent.post(`/api/v1/admin/payments/${body.data.paymentId}/refund`).set('x-csrf-token', admin.csrf).send({ note: 'Asked for a refund.' });
    expect(refund.status).toBe(200);
    expect((await hook()).status).toBe(200);
    expect((await Payment.findById(body.data.paymentId)).status).toBe('refunded');
    expect((await agent.get('/api/v1/memberships/me')).body.data.plan.id).toBe('explorer');
  });
});

describe('who a request is counted against', () => {
  const before = process.env.RENDER;
  afterEach(() => { if (before === undefined) delete process.env.RENDER; else process.env.RENDER = before; });
  const req = { ip: '172.70.1.1', headers: { 'cf-connecting-ip': '203.0.113.9' }, body: { email: ' Someone@Example.com ' } };

  it('counts the visitor, not the network in front of the server', () => {
    process.env.RENDER = 'true';
    expect(clientAddress(req)).toBe('203.0.113.9');
    expect(accountAddress(req)).toBe('203.0.113.9|someone@example.com');
  });

  it('ignores the header where nothing guarantees it, and when it is not an address', () => {
    delete process.env.RENDER;
    expect(clientAddress(req)).toBe('172.70.1.1');
    process.env.RENDER = 'true';
    expect(clientAddress({ ...req, headers: { 'cf-connecting-ip': 'nonsense' } })).toBe('172.70.1.1');
  });

  it('refuses an unknown website plainly and never writes a strange request id to the logs', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', 'https://elsewhere.example').set('X-Request-Id', '<script>alert(1)</script>');
    expect(res.status).toBe(403);
    expect(res.headers['x-request-id']).toMatch(/^[\w-]{8,64}$/);
  });
});
