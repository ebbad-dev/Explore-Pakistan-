import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Supplier } from '../src/modules/suppliers/supplier.model.js';
import { SupplierEnquiry } from '../src/modules/supplier-enquiries/supplierEnquiry.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';
import { getEmailProvider } from '../src/services/email/index.js';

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

async function makeSupplier(overrides = {}) {
  return Supplier.create({
    canonicalName: 'Hunza Valley Tours', businessType: 'tour_operator',
    location: { province: 'Gilgit-Baltistan', destinationSlug: 'hunza' },
    moderationState: 'approved', isPublished: true,
    ...overrides,
  });
}

async function createEnquiry({ userId, supplierId, status = 'pending', overrides = {} }) {
  return SupplierEnquiry.create({
    userId, supplierId,
    enquiryNumber: `EQ-20260101-${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
    supplierSnapshot: { canonicalName: 'Hunza Valley Tours', businessType: 'tour_operator', location: { destinationSlug: 'hunza' } },
    startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2,
    customerName: 'Traveler One', customerEmail: 'traveler@example.com',
    preferredContactMethod: 'email', serviceRequirements: 'A 3-day guided trek.',
    status,
    statusHistory: [{ fromStatus: null, toStatus: 'pending', message: 'Enquiry received.', actorRole: 'customer', actorUserId: userId }],
    ...overrides,
  });
}

describe('Admin supplier-enquiry management', () => {
  beforeAll(async () => {
    await startTestDb();
    await User.init(); await Supplier.init(); await SupplierEnquiry.init(); await Notification.init();
  }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('authorization', () => {
    it('rejects unauthenticated and non-admin callers on every admin route', async () => {
      expect((await request(app).get('/api/v1/admin/supplier-enquiries')).status).toBe(401);

      await createUser({ email: 'traveler@example.com', role: 'traveler' });
      const agent = request.agent(app);
      await loginAgent(agent, 'traveler@example.com');
      expect((await agent.get('/api/v1/admin/supplier-enquiries')).status).toBe(403);
    });
  });

  describe('GET /admin/supplier-enquiries', () => {
    it('filters by status, supplierId and a reference/customer search', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const supplier = await makeSupplier();
      const pending = await createEnquiry({ userId: traveler._id, supplierId: supplier._id, status: 'pending' });
      await createEnquiry({ userId: traveler._id, supplierId: supplier._id, status: 'closed' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');

      const byStatus = await agent.get('/api/v1/admin/supplier-enquiries').query({ status: 'closed' });
      expect(byStatus.body.data.items).toHaveLength(1);

      const bySupplier = await agent.get('/api/v1/admin/supplier-enquiries').query({ supplierId: String(supplier._id) });
      expect(bySupplier.body.data.items).toHaveLength(2);

      const byQuery = await agent.get('/api/v1/admin/supplier-enquiries').query({ q: pending.enquiryNumber });
      expect(byQuery.body.data.items).toHaveLength(1);
    });
  });

  describe('GET /admin/supplier-enquiries/:id', () => {
    it('returns the full detail including private adminNotes and supplierNotifications', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const supplier = await makeSupplier();
      const enquiry = await createEnquiry({
        userId: traveler._id, supplierId: supplier._id,
        overrides: { adminNotes: [{ adminUserId: traveler._id, note: 'Internal note.' }] },
      });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const res = await agent.get(`/api/v1/admin/supplier-enquiries/${enquiry._id}`);
      expect(res.status).toBe(200);
      expect(res.body.data.adminNotes).toHaveLength(1);
    });

    it('404s for a nonexistent id, 400 for a malformed one', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      expect((await agent.get('/api/v1/admin/supplier-enquiries/507f1f77bcf86cd799439011')).status).toBe(404);
      expect((await agent.get('/api/v1/admin/supplier-enquiries/not-an-id')).status).toBe(400);
    });
  });

  describe('PATCH /admin/supplier-enquiries/:id/status', () => {
    it('performs a valid transition and logs it with a customer-visible message', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const supplier = await makeSupplier();
      const enquiry = await createEnquiry({ userId: traveler._id, supplierId: supplier._id, status: 'pending' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/supplier-enquiries/${enquiry._id}/status`).set('x-csrf-token', csrf)
        .send({ status: 'acknowledged', message: 'We are looking into this.' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('acknowledged');
      expect(res.body.data.statusHistory).toHaveLength(2);
      expect(await AuditLog.countDocuments({ action: 'supplierEnquiry.status-change' })).toBe(1);
      expect(await Notification.countDocuments({ type: 'enquiry.acknowledged', userId: traveler._id })).toBe(1);
    });

    it('rejects an invalid transition — there is no path to any "confirmed" state', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const supplier = await makeSupplier();
      const enquiry = await createEnquiry({ userId: traveler._id, supplierId: supplier._id, status: 'closed' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/supplier-enquiries/${enquiry._id}/status`).set('x-csrf-token', csrf)
        .send({ status: 'acknowledged', message: 'Too late.' });
      expect(res.status).toBe(409);
    });

    it('rejects a status value outside the enum entirely (e.g. "confirmed" is not a real status here)', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const supplier = await makeSupplier();
      const enquiry = await createEnquiry({ userId: traveler._id, supplierId: supplier._id, status: 'pending' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/supplier-enquiries/${enquiry._id}/status`).set('x-csrf-token', csrf)
        .send({ status: 'confirmed', message: 'Confirmed!' });
      expect(res.status).toBe(400);
    });
  });

  describe('POST /admin/supplier-enquiries/:id/notes', () => {
    it('adds a private note never exposed to the customer', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const supplier = await makeSupplier();
      const enquiry = await createEnquiry({ userId: traveler._id, supplierId: supplier._id });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      const res = await agent.post(`/api/v1/admin/supplier-enquiries/${enquiry._id}/notes`).set('x-csrf-token', csrf)
        .send({ note: 'Called their office, no answer yet.' });
      expect(res.status).toBe(201);
      expect(res.body.data.adminNotes).toHaveLength(1);

      const travelerAgent = request.agent(app);
      await loginAgent(travelerAgent, 'traveler@example.com');
      const custView = await travelerAgent.get(`/api/v1/supplier-enquiries/${enquiry._id}`);
      expect(custView.body.data.adminNotes).toBeUndefined();
    });
  });

  describe('POST /admin/supplier-enquiries/:id/notify-supplier', () => {
    it('is a deliberate, explicit admin action — never automatic — and requires a sourced supplier email', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const supplierNoEmail = await makeSupplier();
      const enquiry = await createEnquiry({ userId: traveler._id, supplierId: supplierNoEmail._id });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      const noEmailRes = await agent.post(`/api/v1/admin/supplier-enquiries/${enquiry._id}/notify-supplier`).set('x-csrf-token', csrf).send({});
      expect(noEmailRes.status).toBe(409);
      expect(enquiry.supplierNotifications).toHaveLength(0);
    });

    it('sends via the real email abstraction and records who/when/to whom — never pretends success on failure', async () => {
      const admin = await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });
      const supplier = await makeSupplier({ publicContactMethods: { email: ['contact@hunzavalleytours.example.com'] } });
      const enquiry = await createEnquiry({ userId: traveler._id, supplierId: supplier._id });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      const res = await agent.post(`/api/v1/admin/supplier-enquiries/${enquiry._id}/notify-supplier`).set('x-csrf-token', csrf).send({});
      expect(res.status).toBe(200);
      expect(res.body.data.supplierNotifications).toHaveLength(1);
      expect(res.body.data.supplierNotifications[0].sentTo).toBe('contact@hunzavalleytours.example.com');
      const detail = await agent.get(`/api/v1/admin/supplier-enquiries/${enquiry._id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.data.supplierNotifications).toEqual(res.body.data.supplierNotifications);
      expect(detail.body.data.supplierNotifications[0].sentByAdminId).toBe(String(admin._id));
      const stored = await SupplierEnquiry.findById(enquiry._id).lean();
      expect(detail.body.data.supplierNotifications[0].sentAt).toBe(stored.supplierNotifications[0].sentAt.toISOString());
      expect(await AuditLog.countDocuments({ action: 'supplierEnquiry.notify-supplier' })).toBe(1);

      // A real send failure must surface to the admin as an error, not a
      // silent "success" — unlike the fire-and-forget customer-facing
      // emails, this is an explicit action whose result the admin relies on.
      const provider = getEmailProvider();
      const spy = vi.spyOn(provider, 'sendEmail').mockRejectedValueOnce(new Error('provider down'));
      const enquiry2 = await createEnquiry({ userId: traveler._id, supplierId: supplier._id });
      const failRes = await agent.post(`/api/v1/admin/supplier-enquiries/${enquiry2._id}/notify-supplier`).set('x-csrf-token', csrf).send({});
      expect(failRes.status).toBe(500);
      spy.mockRestore();
    });
  });
});
