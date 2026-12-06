import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Package } from '../src/modules/packages/package.model.js';
import { Trip } from '../src/modules/trips/trip.model.js';
import { BookingRequest } from '../src/modules/booking-requests/bookingRequest.model.js';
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

function validPackagePayload(overrides = {}) {
  return {
    slug: 'new-package', title: 'New Package', destinationSlugs: ['hunza'],
    operator: { name: 'Real Operator', sourceUrl: 'https://real-operator.example.com/tour' },
    priceVerifiedAt: '2026-01-01T00:00:00.000Z',
    priceAmount: 50000,
    durationLabel: '5 days',
    duration: { minDays: 4, maxDays: 5 },
    ...overrides,
  };
}

function packageFixture(overrides = {}) {
  return Package.create(validPackagePayload({ slug: `fixture-${Math.random().toString(36).slice(2)}`, ...overrides }));
}

describe('Admin package management', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Package.init(); await BookingRequest.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('authorization', () => {
    it('rejects unauthenticated requests with 401', async () => {
      expect((await request(app).get('/api/v1/admin/packages')).status).toBe(401);
    });

    it('rejects a traveler with 403', async () => {
      const agent = request.agent(app);
      await loginAsTraveler(agent);
      expect((await agent.get('/api/v1/admin/packages')).status).toBe(403);
    });
  });

  it('creates a package, logs it, and makes it available on the public API', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);

    const res = await agent.post('/api/v1/admin/packages').set('x-csrf-token', csrf).send(validPackagePayload());
    expect(res.status).toBe(201);
    expect(res.body.data.bookingMode).toBe('inquiry-only');

    expect((await request(app).get('/api/v1/packages/new-package')).status).toBe(200);
    expect(await AuditLog.countDocuments({ action: 'package.create' })).toBe(1);
  });

  it('rejects a non-https operator sourceUrl', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/admin/packages').set('x-csrf-token', csrf).send(validPackagePayload({ operator: { name: 'Op', sourceUrl: 'http://not-secure.example.com' } }));
    expect(res.status).toBe(400);
  });

  it('rejects a malformed duration range and a negative price', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    expect((await agent.post('/api/v1/admin/packages').set('x-csrf-token', csrf).send(validPackagePayload({ duration: { minDays: 9, maxDays: 2 } }))).status).toBe(400);
    expect((await agent.post('/api/v1/admin/packages').set('x-csrf-token', csrf).send(validPackagePayload({ priceAmount: -500 }))).status).toBe(400);
  });

  it('rejects an attempt to set bookingMode via the request body (field not in the allowlist/schema)', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/admin/packages').set('x-csrf-token', csrf).send({ ...validPackagePayload(), bookingMode: 'instant' });
    expect(res.status).toBe(400); // rejected by the .strict() schema, not silently dropped
  });

  it('logs a price change distinctly from an ordinary update', async () => {
    const pkg = await packageFixture({ priceAmount: 10000 });
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    await agent.patch(`/api/v1/admin/packages/${pkg._id}`).set('x-csrf-token', csrf).send({ priceAmount: 20000 });

    const logs = await AuditLog.find({ resourceId: pkg._id }).lean();
    expect(logs.map((l) => l.action)).toContain('package.price-change');
  });

  it('preserves price-verification metadata unless explicitly changed', async () => {
    const pkg = await packageFixture({ priceVerifiedAt: new Date('2026-01-01') });
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    const res = await agent.patch(`/api/v1/admin/packages/${pkg._id}`).set('x-csrf-token', csrf).send({ title: 'Renamed' });
    expect(new Date(res.body.data.priceVerifiedAt).toISOString()).toBe(new Date('2026-01-01').toISOString());
  });

  it('refuses to hard-delete a package referenced by a trip, and succeeds once nothing references it', async () => {
    const pkg = await packageFixture();
    const traveler = await User.create({ name: 'Owner', email: 'owner@example.com', passwordHash: 'x', role: 'traveler' });
    await Trip.create({ userId: traveler._id, title: 'Trip', packages: [{ packageId: pkg.slug, quantity: 1 }] });

    const agent = request.agent(app);
    await loginAsAdmin(agent);
    let csrf = await getCsrf(agent);
    expect((await agent.delete(`/api/v1/admin/packages/${pkg._id}`).set('x-csrf-token', csrf)).status).toBe(409);

    await Trip.deleteMany({});
    csrf = await getCsrf(agent);
    expect((await agent.delete(`/api/v1/admin/packages/${pkg._id}`).set('x-csrf-token', csrf)).status).toBe(200);
    expect(await Package.findById(pkg._id)).toBeNull();
  });

  it('refuses to hard-delete a package referenced by a booking request', async () => {
    const pkg = await packageFixture();
    const traveler = await User.create({ name: 'Owner Two', email: 'owner2@example.com', passwordHash: 'x', role: 'traveler' });
    await BookingRequest.create({
      userId: traveler._id, requestNumber: 'EP-20260101-AAAAAA', packageId: pkg._id,
      packageSnapshot: {
        slug: pkg.slug, title: pkg.title, operatorName: 'Real Operator', operatorSourceUrl: 'https://real-operator.example.com/tour',
        destinationSlugs: ['hunza'], durationLabel: '5 days', priceAmount: 50000, currency: 'PKR',
        priceBasis: 'per-person', priceQualifier: 'starting-from', priceVerifiedAt: new Date('2026-01-01'),
      },
      startDate: '2026-07-01', endDate: '2026-07-05', travelerCount: 2,
      customerName: 'Owner Two', customerEmail: 'owner2@example.com', preferredContactMethod: 'email',
    });

    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);
    const res = await agent.delete(`/api/v1/admin/packages/${pkg._id}`).set('x-csrf-token', csrf);
    expect(res.status).toBe(409);
    expect(await Package.findById(pkg._id)).not.toBeNull();
  });

  it('404s for a nonexistent id, requires CSRF on mutation', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    expect((await agent.get('/api/v1/admin/packages/507f1f77bcf86cd799439011')).status).toBe(404);
    expect((await agent.post('/api/v1/admin/packages').send(validPackagePayload())).status).toBe(403);
  });
});
