import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import mongoose from 'mongoose';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Package } from '../src/modules/packages/package.model.js';
import { Supplier } from '../src/modules/suppliers/supplier.model.js';
import { SupplierEnquiry } from '../src/modules/supplier-enquiries/supplierEnquiry.model.js';
import { BookingRequest } from '../src/modules/booking-requests/bookingRequest.model.js';
import { Payment } from '../src/modules/memberships/payment.model.js';
import { searchPackages } from '../src/modules/concierge/tools/packageTools.js';
import { escapeRegex } from '../src/utils/escapeRegex.js';

const app = createApp();

// Each string is a complete literal that exists in exactly one "target" record.
const ADVERSARIAL = ['.', '[', '.*', '(a+)+$', '((x|y)*)*', '[^]', 'a{2,}', '\\', '^$', '?'];

describe('escapeRegex', () => {
  it.each(ADVERSARIAL)('matches %s only as a literal', (input) => {
    const pattern = new RegExp(escapeRegex(input), 'i');
    expect(pattern.test(`before ${input} after`)).toBe(true);
    expect(pattern.test('plain words aaaa xy')).toBe(false);
  });
});

describe('literal search across endpoints', () => {
  let agent;
  let userId;

  beforeAll(async () => {
    await startTestDb();
    await User.init();
  }, 180_000);
  afterAll(async () => { await stopTestDb(); });

  beforeEach(async () => {
    await clearTestDb();
    const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
    const admin = await User.create({
      name: 'Admin', email: 'admin@example.com', passwordHash, emailVerified: true, role: 'admin',
    });
    userId = admin._id;
    agent = request.agent(app);
    const csrf = (await agent.get('/api/v1/auth/csrf-token')).body.data.csrfToken;
    await agent.post('/api/v1/auth/login').set('x-csrf-token', csrf).send({ email: 'admin@example.com', password: 'password123' });
    // Emails are searched too, so no fixture email may contain "." or similar.
    await User.updateOne({ _id: userId }, { email: 'admin@local' });
  });

  // One decoy that no adversarial input occurs in, plus one target containing it.
  async function seed(input) {
    const labels = ['Plain Words aaaa xy', `Target ${input} Label`];
    for (const [index, label] of labels.entries()) {
      await Package.create({
        slug: `package-${index}`, title: label, destinationSlugs: ['hunza'],
        isPublished: true, operator: { name: 'Operator', sourceUrl: 'https://example.com' },
        priceVerifiedAt: new Date(), priceAmount: 100, durationLabel: '3 days', duration: { minDays: 3, maxDays: 3 },
      });
      // Targets alternate between the two supplier name fields.
      await Supplier.create({
        canonicalName: index === 0 ? label : 'Second Supplier', alternativeNames: index === 0 ? [] : [label],
        businessType: 'tour_operator', moderationState: 'approved', isPublished: true,
      });
      await User.create({ name: label, email: `user${index}@local`, passwordHash: 'unused' });
      const contact = { customerName: label, customerEmail: 'traveler@local', preferredContactMethod: 'email' };
      const dates = { startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2 };
      await SupplierEnquiry.create({
        ...contact, ...dates, userId, supplierId: new mongoose.Types.ObjectId(), enquiryNumber: `EQ-${index}`,
        supplierSnapshot: { canonicalName: 'Supplier', businessType: 'tour_operator' }, serviceRequirements: 'Guide.',
      });
      await BookingRequest.create({
        ...contact, ...dates, userId, requestNumber: `EP-${index}`, packageId: new mongoose.Types.ObjectId(),
        packageSnapshot: {
          slug: 'p', title: 'P', operatorName: 'O', operatorSourceUrl: 'https://example.com',
          priceAmount: 1, currency: 'PKR', priceBasis: 'not-stated', priceQualifier: 'starting-from', priceVerifiedAt: new Date(),
        },
      });
      await Payment.create({ userId, planId: 'plus', provider: 'mock', amount: 1, orderRef: index === 0 ? 'ORDER-PLAIN' : `ORDER-${input}-REF` });
    }
  }

  const endpoints = [
    '/api/v1/packages',
    '/api/v1/admin/packages',
    '/api/v1/suppliers',
    '/api/v1/admin/suppliers',
    '/api/v1/admin/users',
    '/api/v1/admin/booking-requests',
    '/api/v1/admin/supplier-enquiries',
    '/api/v1/admin/payments',
  ];

  it.each(ADVERSARIAL)('treats %s literally everywhere', async (input) => {
    await seed(input);
    for (const url of endpoints) {
      const res = await agent.get(url).query({ q: input });
      expect([url, res.status]).toEqual([url, 200]);
      expect([url, res.body.data.items.length]).toEqual([url, 1]);
    }
    const concierge = await searchPackages({ query: input, limit: 10 });
    expect(concierge.items.map((item) => item.slug)).toEqual(['package-1']);
  });

  it('stays case-insensitive and tolerates a NUL byte', async () => {
    await seed('.');
    for (const url of endpoints.filter((u) => !u.endsWith('payments'))) {
      expect([url, (await agent.get(url).query({ q: 'pLaIn wOrDs' })).body.data.items.length]).toEqual([url, 1]);
      const nul = await agent.get(url).query({ q: 'a\0b' });
      expect([url, nul.status, nul.body.data?.items.length]).toEqual([url, 200, 0]);
    }
    expect((await agent.get('/api/v1/admin/payments').query({ q: 'order-plain' })).body.data.items).toHaveLength(1);
  });
});
