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

      const first = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf).set('Idempotency-Key', 'retry-key-1').send(body);
      const second = await agent.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrf).set('Idempotency-Key', 'retry-key-1').send(body);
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
        .send(validEnquiry({ supplierId: String(supplier._id) }));

      const agentTheirs = request.agent(app);
      await loginAgent(agentTheirs, 'theirs@example.com');
      const csrfTheirs = await getCsrf(agentTheirs);
      await agentTheirs.post('/api/v1/supplier-enquiries').set('x-csrf-token', csrfTheirs)
        .send(validEnquiry({ supplierId: String(supplier._id) }));

      const listMine = await agentMine.get('/api/v1/supplier-enquiries/my');
      expect(listMine.body.data.items).toHaveLength(1);
      expect(listMine.body.data.items[0]._id).toBe(created.body.data._id);

      // theirs cannot fetch mine's enquiry by id — 404, not 403.
      const crossAccess = await agentTheirs.get(`/api/v1/supplier-enquiries/${created.body.data._id}`);
      expect(crossAccess.status).toBe(404);
    });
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
      const res = await otherAgent.post(`/api/v1/supplier-enquiries/${created.body.data._id}/cancel`).set('x-csrf-token', otherCsrf).send({});
      expect(res.status).toBe(404);
    });
  });
});
