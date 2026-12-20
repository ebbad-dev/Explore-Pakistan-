import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Supplier } from '../src/modules/suppliers/supplier.model.js';
import { Trip } from '../src/modules/trips/trip.model.js';
import { SupplierEnquiry } from '../src/modules/supplier-enquiries/supplierEnquiry.model.js';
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

async function makeSupplier(overrides = {}) {
  return Supplier.create({
    canonicalName: 'Hunza Valley Tours', businessType: 'tour_operator',
    location: { province: 'Gilgit-Baltistan', destinationSlug: 'hunza' },
    moderationState: 'approved', isPublished: true,
    ...overrides,
  });
}

function validEnquiry(overrides = {}) {
  return {
    startDate: '2026-07-01', endDate: '2026-07-06',
    travelerCount: 2, preferredContactMethod: 'email',
    serviceRequirements: 'Looking for a 3-day guided trek with a local driver.',
    ...overrides,
  };
}

const enquiryUrl = '/api/v1/supplier-enquiries';

function expectEnquiry(data, privateValues = []) {
  expect(Object.keys(data).sort()).toEqual([
    '_id', 'enquiryNumber', 'supplierSnapshot', 'sourceContext', 'startDate', 'endDate', 'travelerCount',
    'flexibleDates', 'customerName', 'customerEmail', 'preferredContactMethod', 'serviceRequirements',
    'status', 'statusHistory', 'createdAt', 'updatedAt',
  ].sort());
  expect(data._id).toMatch(/^[a-f0-9]{24}$/);
  expect(Object.keys(data.supplierSnapshot).sort()).toEqual(['canonicalName', 'businessType', 'location', 'officialWebsite'].sort());
  expect(Object.keys(data.supplierSnapshot.location).sort()).toEqual(['province', 'district', 'locality', 'destinationSlug'].sort());
  expect(Object.keys(data.sourceContext).sort()).toEqual(['destinationSlug', 'tripId']);
  expect(data.statusHistory.length).toBeGreaterThan(0);
  for (const entry of data.statusHistory) {
    expect(Object.keys(entry).sort()).toEqual(['fromStatus', 'toStatus', 'message', 'actorRole', 'createdAt'].sort());
  }
  const json = JSON.stringify(data);
  for (const value of privateValues) expect(json).not.toContain(String(value));
}

async function enquiryEffects() {
  return {
    audits: await AuditLog.countDocuments({ action: /^supplierEnquiry\./ }),
    created: await AuditLog.countDocuments({ action: 'supplierEnquiry.create' }),
    notifications: await Notification.countDocuments({ type: /^enquiry\./ }),
    received: await Notification.countDocuments({ type: 'enquiry.received' }),
    emails: getEmailProvider()._sent.length,
  };
}

describe('Supplier enquiries API (customer)', () => {
  beforeAll(async () => {
    await startTestDb();
    await User.init(); await Supplier.init(); await Trip.init(); await SupplierEnquiry.init(); await Notification.init();
  }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('authentication', () => {
    it('rejects every route for an anonymous caller', async () => {
      const supplier = await makeSupplier();
      expect((await request(app).post('/api/v1/supplier-enquiries').send(validEnquiry({ supplierId: String(supplier._id) }))).status).toBe(401);
      expect((await request(app).get('/api/v1/supplier-enquiries/my')).status).toBe(401);
      expect((await request(app).get('/api/v1/supplier-enquiries/507f1f77bcf86cd799439011')).status).toBe(401);
      expect((await request(app).post('/api/v1/supplier-enquiries/507f1f77bcf86cd799439011/cancel').send({})).status).toBe(401);
    });
  });

  describe('POST /supplier-enquiries', () => {
    it('creates an enquiry, snapshotting the supplier server-side and using the session identity, not the body', async () => {
      await createVerifiedUser({ email: 'traveler@example.com', name: 'Real Traveler' });
      const supplier = await makeSupplier();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf)
        .send(validEnquiry({ supplierId: String(supplier._id) }));
      expect(res.status).toBe(201);
      expect(res.body.data.enquiryNumber).toMatch(/^EQ-\d{8}-[0-9A-F]{6}$/);
      expect(res.body.data.status).toBe('pending');
      expect(res.body.data.customerName).toBe('Real Traveler');
      expect(res.body.data.customerEmail).toBe('traveler@example.com');
      expect(res.body.data.supplierSnapshot.canonicalName).toBe('Hunza Valley Tours');
      expect(res.body.data.statusHistory).toHaveLength(1);
      expect(res.body.data.adminNotes).toBeUndefined();
      expect(res.body.data.supplierNotifications).toBeUndefined();

      expect(await AuditLog.countDocuments({ action: 'supplierEnquiry.create' })).toBe(1);
      expect(await Notification.countDocuments({ type: 'enquiry.received' })).toBe(1);
    });

    it('rejects an attempt to inject userId, status or a supplierSnapshot directly', async () => {
      await createVerifiedUser();
      const supplier = await makeSupplier();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf)
        .send({ ...validEnquiry({ supplierId: String(supplier._id) }), status: 'closed', userId: '507f1f77bcf86cd799439011' });
      expect(res.status).toBe(400);
    });

    it('404s for a supplier that does not exist', async () => {
      await createVerifiedUser();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf)
        .send(validEnquiry({ supplierId: '507f1f77bcf86cd799439011' }));
      expect(res.status).toBe(404);
    });

    it('404s for an unpublished (draft) supplier — never confirms its existence', async () => {
      await createVerifiedUser();
      const draft = await makeSupplier({ moderationState: 'draft', isPublished: false });
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf)
        .send(validEnquiry({ supplierId: String(draft._id) }));
      expect(res.status).toBe(404);
    });

    it('rejects startDate after endDate', async () => {
      await createVerifiedUser();
      const supplier = await makeSupplier();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf)
        .send(validEnquiry({ supplierId: String(supplier._id), startDate: '2026-07-10', endDate: '2026-07-01' }));
      expect(res.status).toBe(400);
    });

    it('requires a phone number when the preferred contact method is not email', async () => {
      await createVerifiedUser();
      const supplier = await makeSupplier();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf)
        .send(validEnquiry({ supplierId: String(supplier._id), preferredContactMethod: 'whatsapp' }));
      expect(res.status).toBe(400);
    });

    it('requires a CSRF token', async () => {
      await createVerifiedUser();
      const supplier = await makeSupplier();
      const agent = request.agent(app);
      await loginAgent(agent);
      const res = await agent.post('/api/v1/supplier-enquiries').send(validEnquiry({ supplierId: String(supplier._id) }));
      expect(res.status).toBe(403);
    });

    it('replays an idempotent retry instead of creating a second enquiry', async () => {
      await createVerifiedUser();
      const supplier = await makeSupplier();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const body = validEnquiry({ supplierId: String(supplier._id) });

      const emails = getEmailProvider()._sent.length;
      const first = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf).set('Idempotency-Key', 'retry-key-1').send(body);
      const effects = await enquiryEffects();
      expect(effects).toMatchObject({ created: 1, received: 1, emails: emails + 1 });
      const second = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf).set('Idempotency-Key', 'retry-key-1').send(body);
      expectEnquiry(first.body.data, ['retry-key-1', supplier._id]);
      expectEnquiry(second.body.data, ['retry-key-1', supplier._id]);
      expect(first.body.data.sourceContext).toEqual({ tripId: null, destinationSlug: '' });
      expect(second.body.data).toEqual(first.body.data);
      expect(await enquiryEffects()).toEqual(effects);
      expect(first.status).toBe(201);
      expect(second.status).toBe(200);
      expect(second.body.data.enquiryNumber).toBe(first.body.data.enquiryNumber);
      expect(await SupplierEnquiry.countDocuments({})).toBe(1);
      expect(await Notification.countDocuments({ type: 'enquiry.received' })).toBe(1);
    });

    describe('trip-planner origin', () => {
      it('accepts a tripId that genuinely belongs to the caller and records it as provenance', async () => {
        const user = await createVerifiedUser();
        const supplier = await makeSupplier();
        const trip = await Trip.create({ userId: user._id, title: 'Northern loop' });
        const agent = request.agent(app);
        await loginAgent(agent);
        const csrf = await getCsrf(agent);

        const res = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf)
          .send(validEnquiry({ supplierId: String(supplier._id), tripId: String(trip._id), destinationSlug: 'hunza' }));
        expect(res.status).toBe(201);
        expect(String(res.body.data.sourceContext.tripId)).toBe(String(trip._id));
        expect(res.body.data.sourceContext.destinationSlug).toBe('hunza');
      });

      it("404s for a tripId that belongs to someone else — never silently drops or confirms it", async () => {
        const owner = await createVerifiedUser({ email: 'owner@example.com' });
        await createVerifiedUser({ email: 'traveler@example.com' });
        const supplier = await makeSupplier();
        const othersTrip = await Trip.create({ userId: owner._id, title: 'Not yours' });
        const agent = request.agent(app);
        await loginAgent(agent, 'traveler@example.com');
        const csrf = await getCsrf(agent);

        const res = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf)
          .send(validEnquiry({ supplierId: String(supplier._id), tripId: String(othersTrip._id) }));
        expect(res.status).toBe(404);
      });
    });
  });

  describe('GET /supplier-enquiries/my and /:id — data isolation', () => {
    it('only ever returns the caller\'s own enquiries, never adminNotes or supplierNotifications', async () => {
      const mine = await createVerifiedUser({ email: 'mine@example.com' });
      const theirs = await createVerifiedUser({ email: 'theirs@example.com' });
      const supplier = await makeSupplier();

      const agentMine = request.agent(app);
      await loginAgent(agentMine, 'mine@example.com');
      const csrfMine = await getCsrf(agentMine);
      const created = await agentMine.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrfMine)
        .set('Idempotency-Key', 'shared-key').send(validEnquiry({ supplierId: String(supplier._id) }));
      expect(created.status).toBe(201);

      const agentTheirs = request.agent(app);
      await loginAgent(agentTheirs, 'theirs@example.com');
      const csrfTheirs = await getCsrf(agentTheirs);
      const second = await agentTheirs.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrfTheirs)
        .set('Idempotency-Key', 'shared-key').send(validEnquiry({ supplierId: String(supplier._id) }));
      expect(second.status).toBe(201);
      expect(second.body.data._id).not.toBe(created.body.data._id);
      expect(second.body.data.enquiryNumber).not.toBe(created.body.data.enquiryNumber);
      expect(second.body.data.customerEmail).toBe(theirs.email);
      expect(await SupplierEnquiry.countDocuments({ idempotencyKey: 'shared-key' })).toBe(2);

      const listMine = await agentMine.get('/api/v1/supplier-enquiries/my');
      expect(listMine.body.data.items).toHaveLength(1);
      expect(listMine.body.data.items[0]._id).toBe(created.body.data._id);
      expect(listMine.status).toBe(200);
      expect(listMine.body.data.pagination).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
      expectEnquiry(listMine.body.data.items[0], [mine._id, theirs._id, supplier._id, 'shared-key']);
      expect(listMine.body.data.items[0]).toEqual(created.body.data);

      // theirs cannot fetch mine's enquiry by id — 404, not 403.
      const crossAccess = await agentTheirs.get(`/api/v1/supplier-enquiries/${created.body.data._id}`);
      expect(crossAccess.status).toBe(404);
      const missing = await agentTheirs.get(`${enquiryUrl}/507f1f77bcf86cd799439011`);
      expect(missing.status).toBe(404);
      expect(crossAccess.body.message).toBe(missing.body.message);
      expect((await agentMine.get(`${enquiryUrl}/bad-id`)).status).toBe(400);
    });
  });

  it('keeps supplier contact records private through admin updates, replay and customer cancellation', async () => {
    const owner = await createVerifiedUser();
    const admin = await createVerifiedUser({ email: 'admin@example.com', role: 'admin' });
    const supplier = await makeSupplier();
    const trip = await Trip.create({ userId: owner._id, title: 'Private trip title' });
    const customer = request.agent(app);
    const staff = request.agent(app);
    await loginAgent(customer);
    await loginAgent(staff, admin.email);
    const csrf = await getCsrf(customer);
    const staffCsrf = await getCsrf(staff);
    const key = 'private-enquiry-key';
    const context = { tripId: String(trip._id), destinationSlug: 'hunza' };
    const body = validEnquiry({ supplierId: String(supplier._id), ...context, customerPhone: '+923001234888' });
    const submit = () => customer.post(enquiryUrl).set('x-csrf-token', csrf).set('Idempotency-Key', key).send(body);
    const first = await submit();
    expect(first.status).toBe(201);
    const id = first.body.data._id;
    const adminUrl = `/api/v1/admin/supplier-enquiries/${id}`;
    const note = 'Private supplier discussion.';
    const notification = { sentTo: 'private-supplier@example.com', sentAt: new Date('2026-05-02T10:00:00.000Z'), sentByAdminId: admin._id };
    const secrets = [owner._id, admin._id, supplier._id, key, body.customerPhone, note, notification.sentTo, notification.sentAt.toISOString(), trip.title];
    expectEnquiry(first.body.data, secrets);
    expect(first.body.data.sourceContext).toEqual(context);
    expect((await staff.post(`${adminUrl}/notes`).set('x-csrf-token', staffCsrf).send({ note })).status).toBe(201);
    const message = 'We are checking your requested dates.';
    const update = await staff.patch(`${adminUrl}/status`).set('x-csrf-token', staffCsrf).send({ status: 'acknowledged', message });
    expect(update.status).toBe(200);
    const doc = await SupplierEnquiry.findById(id);
    doc.supplierNotifications.push(notification);
    await doc.save();

    async function checkState(status) {
      const effects = await enquiryEffects();
      const detail = await customer.get(`${enquiryUrl}/${id}`);
      const list = await customer.get(`${enquiryUrl}/my`);
      const replay = await submit();
      expect([detail.status, list.status, replay.status]).toEqual([200, 200, 200]);
      expect(list.body.data.items).toHaveLength(1);
      for (const data of [detail.body.data, list.body.data.items[0], replay.body.data]) {
        expectEnquiry(data, secrets);
        expect(data).toEqual(detail.body.data);
        expect(data).toMatchObject({ _id: id, enquiryNumber: first.body.data.enquiryNumber, status, serviceRequirements: body.serviceRequirements });
        expect(data.sourceContext).toEqual(context);
        expect(data.statusHistory[1]).toMatchObject({ fromStatus: 'pending', toStatus: 'acknowledged', actorRole: 'admin', message });
      }
      expect(await enquiryEffects()).toEqual(effects);
      return detail.body.data;
    }

    await checkState('acknowledged');
    const before = await SupplierEnquiry.findById(id).lean();
    expect(before.adminNotes[0].note).toBe(note);
    expect(before.supplierNotifications).toEqual([notification]);
    expect(before.statusHistory[1].actorUserId).toEqual(admin._id);
    const effects = await enquiryEffects();
    const cancelUrl = `${enquiryUrl}/${id}/cancel`;
    expect((await customer.post(cancelUrl).send({})).status).toBe(403);
    expect((await customer.post(cancelUrl).set('x-csrf-token', csrf).send({ status: 'closed' })).status).toBe(400);
    const cancelled = await customer.post(cancelUrl).set('x-csrf-token', csrf).send({ reason: 'New itinerary.' });
    expect(cancelled.status).toBe(200);
    expectEnquiry(cancelled.body.data, secrets);
    expect(cancelled.body.data.statusHistory).toHaveLength(before.statusHistory.length + 1);
    expect(cancelled.body.data.statusHistory.at(-1)).toMatchObject({ fromStatus: 'acknowledged', toStatus: 'cancelled', actorRole: 'customer', message: 'New itinerary.' });
    expect(await enquiryEffects()).toEqual({ ...effects, audits: effects.audits + 1, notifications: effects.notifications + 1, emails: effects.emails + 1 });
    expect(cancelled.body.data).toEqual(await checkState('cancelled'));
    expect((await customer.post(cancelUrl).set('x-csrf-token', csrf).send({})).status).toBe(409);
    const after = await SupplierEnquiry.findById(id).lean();
    expect(after.statusHistory.slice(0, -1)).toEqual(before.statusHistory);
    expect(after.statusHistory.at(-1).actorUserId).toEqual(owner._id);
    expect(after.adminNotes).toEqual(before.adminNotes);
    expect(after.supplierNotifications).toEqual(before.supplierNotifications);
    expect(after.userId).toEqual(owner._id);
    expect(after.supplierId).toEqual(supplier._id);
    expect(after.idempotencyKey).toBe(key);
    expect(after.customerPhone).toBe(body.customerPhone);
    expect(after.sourceContext).toEqual(before.sourceContext);
    const full = await staff.get(adminUrl);
    expect(full.status).toBe(200);
    expect(full.body.data.supplierNotifications).toEqual(JSON.parse(JSON.stringify([notification])));
    expect(full.body.data.adminNotes[0].note).toBe(note);
    expect(full.body.data.statusHistory[1].actorUserId).toBe(String(admin._id));
    expect(full.body.data.customerPhone).toBe(body.customerPhone);
    expect(full.body.data.supplierId).toBe(String(supplier._id));
  });

  it('applies customer privacy to an administrator using their own enquiry routes', async () => {
    const admin = await createVerifiedUser({ role: 'admin' });
    const supplier = await makeSupplier();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrf = await getCsrf(agent);
    const created = await agent.post(enquiryUrl).set('x-csrf-token', csrf).send(validEnquiry({ supplierId: String(supplier._id) }));
    expect(created.status).toBe(201);
    const id = created.body.data._id;
    const note = 'Admin-only information.';
    expect((await agent.post(`/api/v1/admin/supplier-enquiries/${id}/notes`).set('x-csrf-token', csrf).send({ note })).status).toBe(201);
    const detail = await agent.get(`${enquiryUrl}/${id}`);
    expect(detail.status).toBe(200);
    expectEnquiry(detail.body.data, [admin._id, supplier._id, note]);
  });

  describe('POST /supplier-enquiries/:id/cancel', () => {
    it('lets the customer cancel their own pending enquiry', async () => {
      await createVerifiedUser();
      const supplier = await makeSupplier();
      const agent = request.agent(app);
      await loginAgent(agent);
      const csrf = await getCsrf(agent);
      const created = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf)
        .send(validEnquiry({ supplierId: String(supplier._id) }));

      const res = await agent.post(`/api/v1/supplier-enquiries/${created.body.data._id}/cancel`).set('x-csrf-token', csrf).send({});
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('cancelled');
      expect(await Notification.countDocuments({ type: 'enquiry.cancelled' })).toBe(1);
    });

    it('cannot cancel someone else\'s enquiry', async () => {
      await createVerifiedUser({ email: 'owner@example.com' });
      await createVerifiedUser({ email: 'other@example.com' });
      const supplier = await makeSupplier();
      const ownerAgent = request.agent(app);
      await loginAgent(ownerAgent, 'owner@example.com');
      const csrf = await getCsrf(ownerAgent);
      const created = await ownerAgent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf)
        .send(validEnquiry({ supplierId: String(supplier._id) }));

      const otherAgent = request.agent(app);
      await loginAgent(otherAgent, 'other@example.com');
      const otherCsrf = await getCsrf(otherAgent);
      const before = await SupplierEnquiry.findById(created.body.data._id).lean();
      const effects = await enquiryEffects();
      const res = await otherAgent.post(`/api/v1/supplier-enquiries/${created.body.data._id}/cancel`).set('x-csrf-token', otherCsrf).send({});
      expect(res.status).toBe(404);
      const missing = await otherAgent.post(`${enquiryUrl}/507f1f77bcf86cd799439011/cancel`).set('x-csrf-token', otherCsrf).send({});
      expect(missing.status).toBe(404);
      expect(res.body.message).toBe(missing.body.message);
      expect(await SupplierEnquiry.findById(created.body.data._id).lean()).toEqual(before);
      expect(await enquiryEffects()).toEqual(effects);
    });
  });
});
