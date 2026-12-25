import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { BookingRequest } from '../src/modules/booking-requests/bookingRequest.model.js';
import { SupplierEnquiry } from '../src/modules/supplier-enquiries/supplierEnquiry.model.js';

const app = createApp();
const newId = () => new mongoose.Types.ObjectId();

async function createUser(email, extra = {}) {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  return User.create({ name: 'Traveler', email, passwordHash, emailVerified: true, role: 'traveler', ...extra });
}

async function login(email) {
  const agent = request.agent(app);
  const csrf = (await agent.get('/api/v1/auth/csrf-token')).body.data.csrfToken;
  await agent.post('/api/v1/auth/login').set('x-csrf-token', csrf).send({ email, password: 'password123' });
  return agent;
}

function common(user) {
  return {
    userId: user._id, startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2,
    customerName: user.name, customerEmail: user.email, customerPhone: 'SECRETPHONE', preferredContactMethod: 'email',
    adminNotes: [{ adminUserId: newId(), note: 'SECRETNOTE' }],
    statusHistory: [{ toStatus: 'pending', message: 'Received.', actorRole: 'customer', actorUserId: user._id }],
  };
}

const kinds = [
  {
    name: 'booking inquiry',
    base: '/api/v1/booking-requests',
    reference: 'EP-20261223-ABC123',
    filename: 'explore-pakistan-booking-inquiry-EP-20261223-ABC123.pdf',
    secrets: ['SECRETNOTE', 'SECRETPHONE', 'SECRETKEY', 'SECRETREF', 'SECRETWHY'],
    create: (user, extra = {}) => BookingRequest.create({
      ...common(user),
      requestNumber: 'EP-20261223-ABC123', idempotencyKey: 'SECRETKEY', packageId: newId(),
      packageSnapshot: {
        slug: 'trek', title: 'Trek', operatorName: 'Operator', operatorSourceUrl: 'https://op.example.com',
        priceAmount: 75000, currency: 'PKR', priceBasis: 'per-person', priceQualifier: 'starting-from',
        priceVerifiedAt: new Date('2026-01-01'),
      },
      status: 'confirmed',
      confirmation: {
        method: 'operator-email', reference: 'SECRETREF', confirmedAt: new Date(),
        recordedByAdminId: newId(), internalExplanation: 'SECRETWHY',
      },
      ...extra,
    }),
    unsupported: { additionalRequirements: 'براہ کرم' },
  },
  {
    name: 'supplier enquiry',
    base: '/api/v1/supplier-enquiries',
    reference: 'EQ-20261223-ABC123',
    filename: 'explore-pakistan-supplier-enquiry-EQ-20261223-ABC123.pdf',
    secrets: ['SECRETNOTE', 'SECRETPHONE', 'SECRETKEY', 'SECRETSEND'],
    create: (user, extra = {}) => SupplierEnquiry.create({
      ...common(user),
      enquiryNumber: 'EQ-20261223-ABC123', idempotencyKey: 'SECRETKEY', supplierId: newId(),
      supplierSnapshot: { canonicalName: 'Hunza Tours', businessType: 'tour_operator' },
      serviceRequirements: 'A driver.',
      supplierNotifications: [{ sentTo: 'SECRETSEND@example.com', sentAt: new Date(), sentByAdminId: newId() }],
      ...extra,
    }),
    unsupported: { serviceRequirements: 'گائیڈ چاہیے' },
  },
];

const binary = (res, done) => {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

// Decodes PDFKit's hex-encoded WinAnsi TJ runs from the compressed page streams.
function pdfText(buffer) {
  const raw = buffer.toString('latin1');
  const out = [];
  for (const [, stream] of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content;
    try { content = zlib.inflateSync(Buffer.from(stream, 'latin1')).toString('latin1'); } catch { continue; }
    for (const [, run] of content.matchAll(/\[([^\]]*)\]\s*TJ/g)) {
      const hex = [...run.matchAll(/<([0-9a-fA-F]*)>/g)].map((m) => m[1]).join('');
      out.push(Buffer.from(hex, 'hex').toString('latin1'));
    }
  }
  return out.join('\n');
}

describe.each(kinds)('$name summary PDF', (kind) => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  const url = (id) => `${kind.base}/${id}/summary.pdf`;
  const expectNoStore = (res) => expect(res.headers['cache-control']).toBe('private, no-store');

  it('rejects an anonymous caller without allowing caching', async () => {
    const res = await request(app).get(url(newId()));
    expect(res.status).toBe(401);
    expectNoStore(res);
  });

  it('rejects a suspended owner', async () => {
    const user = await createUser('a@example.com');
    const doc = await kind.create(user);
    const agent = await login('a@example.com');
    await User.updateOne({ _id: user._id }, { accountStatus: 'suspended' });
    const res = await agent.get(url(doc._id));
    expect(res.status).toBe(403);
    expectNoStore(res);
  });

  it('gives the owner an uncacheable attachment with no internal fields', async () => {
    const user = await createUser('a@example.com');
    const doc = await kind.create(user);
    const agent = await login('a@example.com');
    const res = await agent.get(url(doc._id)).buffer(true).parse(binary);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="${kind.filename}"`);
    expect(Number(res.headers['content-length'])).toBe(res.body.length);
    expect(res.headers.etag).toBeUndefined();
    expectNoStore(res);

    const text = pdfText(res.body);
    expect(text).toContain(kind.reference); // proves the extraction works
    for (const secret of [...kind.secrets, String(user._id), String(doc._id)]) {
      expect(text).not.toContain(secret);
      expect(res.body.toString('latin1')).not.toContain(secret);
    }
  });

  it('gives another user (including an admin) the same 404 as a missing id', async () => {
    const owner = await createUser('a@example.com');
    const doc = await kind.create(owner);
    await createUser('b@example.com');
    await createUser('admin@example.com', { role: 'admin' });

    for (const email of ['b@example.com', 'admin@example.com']) {
      const agent = await login(email);
      const foreign = await agent.get(url(doc._id));
      const missing = await agent.get(url(newId()));
      expect(foreign.status).toBe(404);
      expect(missing.status).toBe(404);
      expect(foreign.body).toEqual(missing.body);
      expectNoStore(foreign);
    }
  });

  it('returns 400 for a malformed id', async () => {
    await createUser('a@example.com');
    const res = await (await login('a@example.com')).get(url('nope'));
    expect(res.status).toBe(400);
    expectNoStore(res);
  });

  it('returns an honest JSON 422, not a PDF, for unsupported script', async () => {
    const user = await createUser('a@example.com');
    const doc = await kind.create(user, kind.unsupported);
    const res = await (await login('a@example.com')).get(url(doc._id));
    expect(res.status).toBe(422);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(res.body.success).toBe(false);
    expectNoStore(res);
  });
});
