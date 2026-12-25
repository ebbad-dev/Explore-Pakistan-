import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { SupplierEnquiry } from '../src/modules/supplier-enquiries/supplierEnquiry.model.js';
import { sendPdf } from '../src/services/pdf/pdfResponse.js';

const app = createApp();
const newId = () => new mongoose.Types.ObjectId();

async function createUser(email, role = 'traveler') {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  return User.create({ name: 'Traveler', email, passwordHash, emailVerified: true, role });
}

async function login(email) {
  const agent = request.agent(app);
  const csrf = (await agent.get('/api/v1/auth/csrf-token')).body.data.csrfToken;
  await agent.post('/api/v1/auth/login').set('x-csrf-token', csrf).send({ email, password: 'password123' });
  return agent;
}

describe('admin summary PDF routes', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  const urls = (id) => [
    `/api/v1/admin/booking-requests/${id}/summary.pdf`,
    `/api/v1/admin/supplier-enquiries/${id}/summary.pdf`,
  ];

  it('rejects anonymous callers and travellers, uncached', async () => {
    await createUser('t@example.com');
    const traveller = await login('t@example.com');
    for (const url of urls(newId())) {
      const anonymous = await request(app).get(url);
      expect(anonymous.status).toBe(401);
      expect(anonymous.headers['cache-control']).toBe('private, no-store');
      const forbidden = await traveller.get(url);
      expect(forbidden.status).toBe(403);
      expect(forbidden.headers['cache-control']).toBe('private, no-store');
    }
  });

  it('gives an admin an uncacheable attachment, and 404 for a missing id', async () => {
    const owner = await createUser('t@example.com');
    await createUser('admin@example.com', 'admin');
    const doc = await SupplierEnquiry.create({
      userId: owner._id, enquiryNumber: 'EQ-20261223-ABC123', supplierId: newId(),
      supplierSnapshot: { canonicalName: 'Hunza Tours', businessType: 'tour_operator' },
      startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2,
      customerName: owner.name, customerEmail: owner.email, customerPhone: 'SECRETPHONE',
      preferredContactMethod: 'email', serviceRequirements: 'A driver.',
      adminNotes: [{ adminUserId: newId(), note: 'SECRETNOTE' }],
    });
    const admin = await login('admin@example.com');

    const res = await admin.get(urls(doc._id)[1]);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe('attachment; filename="explore-pakistan-supplier-enquiry-EQ-20261223-ABC123.pdf"');
    expect(res.headers['cache-control']).toBe('private, no-store');

    for (const url of urls(newId())) expect((await admin.get(url)).status).toBe(404);
  });
});

describe('PDF response filename', () => {
  it.each(['a"; x="y', '../../etc/passwd', 'EP\r\nSet-Cookie: a=b', '', 'x'.repeat(41)])(
    'never puts unchecked text in the header (%j)',
    (reference) => {
      let headers;
      const res = { status: () => res, set: (h) => { headers = h; return res; }, end: () => {} };
      sendPdf(res, Buffer.from('x'), 'booking-inquiry', reference);
      expect(headers['Content-Disposition']).toBe('attachment; filename="explore-pakistan-booking-inquiry-summary.pdf"');
    },
  );
});
