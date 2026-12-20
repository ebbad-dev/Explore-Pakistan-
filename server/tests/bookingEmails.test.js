import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Package } from '../src/modules/packages/package.model.js';
import { BookingRequest } from '../src/modules/booking-requests/bookingRequest.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';
import { getEmailProvider, _resetEmailProviderForTests } from '../src/services/email/index.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function createUser({ email, role = 'traveler', name = 'Real Traveler' }) {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  return User.create({ name, email, passwordHash, emailVerified: true, role });
}

async function loginAgent(agent, email) {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password: 'password123' });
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

describe('Booking transactional emails', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Package.init(); await BookingRequest.init(); await Notification.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); _resetEmailProviderForTests(); });

  it('sends an "inquiry received" email, clearly stating it is not a confirmed reservation', async () => {
    await createUser({ email: 'traveler@example.com' });
    await makePackage();
    const agent = request.agent(app);
    await loginAgent(agent, 'traveler@example.com');
    const csrf = await getCsrf(agent);

    await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());

    const sent = getEmailProvider()._sent;
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('traveler@example.com');
    expect(sent[0].text).toMatch(/not a confirmed reservation/i);
  });

  it('sends a status-update email when an admin changes the status', async () => {
    await createUser({ email: 'admin@example.com', role: 'admin' });
    await createUser({ email: 'traveler@example.com' });
    await makePackage();

    const customerAgent = request.agent(app);
    await loginAgent(customerAgent, 'traveler@example.com');
    let csrf = await getCsrf(customerAgent);
    const created = await customerAgent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());
    const id = created.body.data._id;
    _resetEmailProviderForTests();

    const adminAgent = request.agent(app);
    await loginAgent(adminAgent, 'admin@example.com');
    csrf = await getCsrf(adminAgent);
    await adminAgent.patch(`/api/v1/admin/booking-requests/${id}/status`).set('x-csrf-token', csrf)
      .send({ status: 'under_review', message: 'We are reviewing your request.' });

    const sent = getEmailProvider()._sent;
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('traveler@example.com');
    expect(sent[0].text).toMatch(/under_review/i);
  });

  it('sends a status-update email on customer cancellation', async () => {
    await createUser({ email: 'traveler@example.com' });
    await makePackage();
    const agent = request.agent(app);
    await loginAgent(agent, 'traveler@example.com');
    let csrf = await getCsrf(agent);
    const created = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());
    const id = created.body.data._id;
    expect(created.status).toBe(201);
    expect(id).toMatch(/^[a-f0-9]{24}$/);
    expect(String((await BookingRequest.findById(id))._id)).toBe(id);
    _resetEmailProviderForTests();

    csrf = await getCsrf(agent);
    const cancelled = await agent.post(`/api/v1/booking-requests/${id}/cancel`).set('x-csrf-token', csrf).send({});
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data._id).toBe(id);
    expect(cancelled.body.data.requestNumber).toBe(created.body.data.requestNumber);

    const sent = getEmailProvider()._sent;
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/cancelled/i);
  });

  it('still saves the request even when the email provider fails', async () => {
    await createUser({ email: 'traveler@example.com' });
    await makePackage();
    const provider = getEmailProvider();
    vi.spyOn(provider, 'sendEmail').mockRejectedValueOnce(new Error('simulated provider outage'));

    const agent = request.agent(app);
    await loginAgent(agent, 'traveler@example.com');
    const csrf = await getCsrf(agent);

    const res = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).send(validInquiry());
    expect(res.status).toBe(201);
    expect(await BookingRequest.countDocuments({})).toBe(1);
  });
});
