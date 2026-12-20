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
import { getEmailProvider } from '../src/services/email/index.js';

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

const bookingUrl = '/api/v1/booking-requests';

function expectBooking(data, privateValues = []) {
  expect(Object.keys(data).sort()).toEqual([
    '_id', 'requestNumber', 'packageSnapshot', 'startDate', 'endDate', 'travelerCount', 'flexibleDates',
    'customerName', 'customerEmail', 'preferredContactMethod', 'additionalRequirements', 'status',
    'statusHistory', 'confirmation', 'createdAt', 'updatedAt',
  ].sort());
  expect(Object.keys(data.packageSnapshot).sort()).toEqual([
    'slug', 'title', 'operatorName', 'operatorSourceUrl', 'destinationSlugs', 'durationLabel',
    'priceAmount', 'currency', 'priceBasis', 'priceQualifier', 'priceVerifiedAt',
  ].sort());
  expect(data._id).toMatch(/^[a-f0-9]{24}$/);
  expect(data.packageSnapshot.destinationSlugs).toEqual(['hunza']);
  expect(data.statusHistory.length).toBeGreaterThan(0);
  for (const entry of data.statusHistory) {
    expect(Object.keys(entry).sort()).toEqual(['fromStatus', 'toStatus', 'message', 'actorRole', 'createdAt'].sort());
  }
  if (data.status === 'confirmed') {
    expect(Object.keys(data.confirmation).sort()).toEqual(['confirmedAt', 'method']);
  } else {
    expect(data.confirmation).toBeNull();
  }
  const json = JSON.stringify(data);
  for (const value of privateValues) expect(json).not.toContain(String(value));
}

async function bookingEffects() {
  return {
    audits: await AuditLog.countDocuments({ action: /^booking\./ }),
    created: await AuditLog.countDocuments({ action: 'booking.create' }),
    notifications: await Notification.countDocuments({ type: /^booking\./ }),
    received: await Notification.countDocuments({ type: 'booking.received' }),
    emails: getEmailProvider()._sent.length,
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

        const emails = getEmailProvider()._sent.length;
        const first = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).set('Idempotency-Key', 'client-key-1').send(validInquiry());
        expect(first.status).toBe(201);
        expectBooking(first.body.data, ['client-key-1']);
        const effects = await bookingEffects();
        expect(effects).toMatchObject({ created: 1, received: 1, emails: emails + 1 });

        const replay = await agent.post('/api/v1/booking-requests').set('x-csrf-token', csrf).set('Idempotency-Key', 'client-key-1').send(validInquiry());
        expect(replay.status).toBe(200);
        expect(replay.body.data.requestNumber).toBe(first.body.data.requestNumber);
        expectBooking(replay.body.data, ['client-key-1']);
        expect(replay.body.data).toEqual(first.body.data);
        expect(await bookingEffects()).toEqual(effects);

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
      const first = await agentA.post(bookingUrl).set('x-csrf-token', csrf).set('Idempotency-Key', 'shared-key').send(validInquiry());
      expect(first.status).toBe(201);

      const agentB = request.agent(app);
      await loginAgent(agentB, 'b@example.com');
      csrf = await getCsrf(agentB);
      const second = await agentB.post(bookingUrl).set('x-csrf-token', csrf).set('Idempotency-Key', 'shared-key').send(validInquiry());
      expect(second.status).toBe(201);
      expect(second.body.data._id).not.toBe(first.body.data._id);
      expect(second.body.data.requestNumber).not.toBe(first.body.data.requestNumber);
      expect(second.body.data.customerEmail).toBe('b@example.com');
      expect(await BookingRequest.countDocuments({ idempotencyKey: 'shared-key' })).toBe(2);

      const res = await agentA.get('/api/v1/booking-requests/my');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].adminNotes).toBeUndefined();
      expect(res.body.data.pagination).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
      expectBooking(res.body.data.items[0], ['shared-key']);
      expect(res.body.data.items[0]).toEqual(first.body.data);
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
      expectBooking(owner.body.data);
      expect(owner.body.data).toEqual(created.body.data);
    });

    it('rejects a malformed id', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      expect((await agent.get('/api/v1/booking-requests/not-an-id')).status).toBe(400);
    });
  });

  it('exposes only current confirmation details and retains private evidence after admin cancellation', async () => {
    const owner = await createVerifiedUser();
    const admin = await createVerifiedUser({ email: 'admin@example.com', role: 'admin' });
    const pkg = await makePackage();
    const customer = request.agent(app);
    const staff = request.agent(app);
    await loginAgent(customer);
    await loginAgent(staff, admin.email);
    const csrf = await getCsrf(customer);
    const staffCsrf = await getCsrf(staff);
    const key = 'private-confirmation-key';
    const body = validInquiry({ customerPhone: '+923001111222', additionalRequirements: 'Window seat.' });
    const submit = () => customer.post(bookingUrl).set('x-csrf-token', csrf).set('Idempotency-Key', key).send(body);
    const first = await submit();
    expect(first.status).toBe(201);
    const id = first.body.data._id;
    const adminUrl = `/api/v1/admin/booking-requests/${id}`;
    const note = 'Private operator callback.';
    const confirmation = {
      method: 'operator-email', confirmedAt: '2026-06-01T12:00:00.000Z',
      reference: 'PRIVATE-OP-883', internalExplanation: 'Private email evidence.',
    };
    const secrets = [owner._id, admin._id, pkg._id, key, body.customerPhone, note, confirmation.reference, confirmation.internalExplanation];
    expectBooking(first.body.data, secrets);
    expect((await staff.post(`${adminUrl}/notes`).set('x-csrf-token', staffCsrf).send({ note })).status).toBe(201);
    const update = async (status, message, extra = {}) => {
      const res = await staff.patch(`${adminUrl}/status`).set('x-csrf-token', staffCsrf).send({ status, message, ...extra });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(status);
    };
    await update('under_review', 'Review started.');
    await update('operator_contacted', 'We contacted the operator.');
    await update('confirmed', 'The operator confirmed your dates.', { confirmation });

    async function checkState(status, publicConfirmation) {
      const effects = await bookingEffects();
      const detail = await customer.get(`${bookingUrl}/${id}`);
      const list = await customer.get(`${bookingUrl}/my`);
      const replay = await submit();
      expect([detail.status, list.status, replay.status]).toEqual([200, 200, 200]);
      expect(list.body.data.items).toHaveLength(1);
      for (const data of [detail.body.data, list.body.data.items[0], replay.body.data]) {
        expectBooking(data, secrets);
        expect(data).toEqual(detail.body.data);
        expect(data).toMatchObject({ _id: id, requestNumber: first.body.data.requestNumber, status, additionalRequirements: body.additionalRequirements });
        expect(data.confirmation).toEqual(publicConfirmation);
        expect(data.statusHistory[3]).toMatchObject({ actorRole: 'admin', toStatus: 'confirmed', message: 'The operator confirmed your dates.' });
      }
      expect(await bookingEffects()).toEqual(effects);
      const stored = await BookingRequest.findById(id).lean();
      expect(stored.status).toBe(status);
      expect(stored.adminNotes[0].note).toBe(note);
      expect(stored.customerPhone).toBe(body.customerPhone);
      expect(stored.idempotencyKey).toBe(key);
      expect(String(stored.statusHistory[3].actorUserId)).toBe(String(admin._id));
      expect(JSON.parse(JSON.stringify(stored.confirmation))).toEqual({ ...confirmation, recordedByAdminId: String(admin._id) });
      const full = await staff.get(adminUrl);
      expect(full.status).toBe(200);
      expect(full.body.data.confirmation).toEqual({ ...confirmation, recordedByAdminId: String(admin._id) });
      expect(full.body.data.userId).toBe(String(owner._id));
      expect(full.body.data.packageId).toBe(String(pkg._id));
      expect(full.body.data.customerPhone).toBe(body.customerPhone);
    }

    await checkState('confirmed', { method: confirmation.method, confirmedAt: confirmation.confirmedAt });
    expect((await customer.post(`${bookingUrl}/${id}/cancel`).set('x-csrf-token', csrf).send({})).status).toBe(409);
    await update('cancelled', 'Operator cancellation confirmed.', { operatorCancellationConfirmed: true });
    await checkState('cancelled', null);
  });

  it('returns a complete cancellation and current replay while preserving notes and actor identities', async () => {
    const owner = await createVerifiedUser({ role: 'admin' });
    const pkg = await makePackage();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrf = await getCsrf(agent);
    const key = 'cancel-booking-key';
    const body = validInquiry({ customerPhone: '+923001234999', additionalRequirements: 'Quiet room.' });
    const submit = () => agent.post(bookingUrl).set('x-csrf-token', csrf).set('Idempotency-Key', key).send(body);
    const created = await submit();
    expect(created.status).toBe(201);
    const id = created.body.data._id;
    const note = 'Private review note.';
    const secrets = [owner._id, pkg._id, key, body.customerPhone, note];
    expectBooking(created.body.data, secrets);
    const adminUrl = `/api/v1/admin/booking-requests/${id}`;
    expect((await agent.post(`${adminUrl}/notes`).set('x-csrf-token', csrf).send({ note })).status).toBe(201);
    expect((await agent.patch(`${adminUrl}/status`).set('x-csrf-token', csrf).send({ status: 'under_review', message: 'Reviewing your dates.' })).status).toBe(200);
    const before = await BookingRequest.findById(id).lean();
    const effects = await bookingEffects();
    const cancelled = await agent.post(`${bookingUrl}/${id}/cancel`).set('x-csrf-token', csrf).send({ reason: 'Plans changed.' });
    expect(cancelled.status).toBe(200);
    expectBooking(cancelled.body.data, secrets);
    expect(cancelled.body.data.status).toBe('cancelled');
    expect(cancelled.body.data.additionalRequirements).toBe(body.additionalRequirements);
    expect(cancelled.body.data.statusHistory).toHaveLength(before.statusHistory.length + 1);
    expect(cancelled.body.data.statusHistory[1].message).toBe('Reviewing your dates.');
    expect(cancelled.body.data.statusHistory.at(-1)).toMatchObject({ fromStatus: 'under_review', toStatus: 'cancelled', actorRole: 'customer', message: 'Plans changed.' });
    const after = await BookingRequest.findById(id).lean();
    expect(after.statusHistory.slice(0, -1)).toEqual(before.statusHistory);
    expect(String(after.statusHistory.at(-1).actorUserId)).toBe(String(owner._id));
    expect(after.adminNotes).toEqual(before.adminNotes);
    expect(after.adminNotes[0].note).toBe(note);
    expect(after.userId).toEqual(owner._id);
    expect(after.packageId).toEqual(pkg._id);
    expect(after.idempotencyKey).toBe(key);
    expect(after.customerPhone).toBe(body.customerPhone);
    const afterEffects = await bookingEffects();
    expect(afterEffects).toEqual({ ...effects, audits: effects.audits + 1, notifications: effects.notifications + 1, emails: effects.emails + 1 });
    const detail = await agent.get(`${bookingUrl}/${id}`);
    const replay = await submit();
    expect(detail.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(detail.body.data).toEqual(cancelled.body.data);
    expect(replay.body.data).toEqual(detail.body.data);
    expect(await bookingEffects()).toEqual(afterEffects);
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
      const before = await BookingRequest.findById(id).lean();
      const effects = await bookingEffects();
      const res = await agentB.post(`/api/v1/booking-requests/${id}/cancel`).set('x-csrf-token', csrfB).send({});
      expect(res.status).toBe(404);
      const missing = await agentB.post(`${bookingUrl}/507f1f77bcf86cd799439011/cancel`).set('x-csrf-token', csrfB).send({});
      expect(missing.status).toBe(404);
      expect(res.body.message).toBe(missing.body.message);
      expect(await BookingRequest.findById(id).lean()).toEqual(before);
      expect(await bookingEffects()).toEqual(effects);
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
