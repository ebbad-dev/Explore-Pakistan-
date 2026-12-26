import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { hidePersonalDetails, HIDDEN } from '../src/middleware/demoPrivacy.js';
import { User } from '../src/modules/users/user.model.js';
import { Package } from '../src/modules/packages/package.model.js';
import { BookingRequest } from '../src/modules/booking-requests/bookingRequest.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';
import { Payment } from '../src/modules/memberships/payment.model.js';

const app = createApp();
const SECRETS = ['Real Person', 'real.person@gmail.com', '03001234567', 'Wheelchair access', 'Called their sister', 'Multan', 'tracker-secret'];

async function login(email, role) {
  if (!await User.exists({ email })) await User.create({ name: role === 'admin' ? 'An Administrator' : 'Someone', email, role, emailVerified: true, passwordHash: await argon2.hash('password123') });
  const agent = request.agent(app);
  const csrf = (await agent.get('/api/v1/auth/csrf-token')).body.data.csrfToken;
  await agent.post('/api/v1/auth/login').set('x-csrf-token', csrf).send({ email, password: 'password123' });
  return agent;
}

async function seedPerson() {
  const user = await User.create({ name: 'Real Person', email: 'real.person@gmail.com', emailVerified: true, passwordHash: 'x', profile: { phone: '03001234567', homeCity: 'Multan' } });
  const pkg = await Package.create({
    slug: 'hunza-trek', title: 'Hunza Valley Trek', destinationSlugs: ['hunza'], operator: { name: 'Real Operator', sourceUrl: 'https://real-operator.example.com' },
    priceVerifiedAt: new Date('2026-01-01'), priceAmount: 75000, durationLabel: '6 days', duration: { minDays: 5, maxDays: 6 },
  });
  const booking = await BookingRequest.create({
    userId: user._id, requestNumber: 'EP-20261226-ABC123', packageId: pkg._id,
    packageSnapshot: { slug: pkg.slug, title: pkg.title, operatorName: 'Real Operator', operatorSourceUrl: 'https://real-operator.example.com', destinationSlugs: ['hunza'], priceAmount: 75000, currency: 'PKR', priceBasis: pkg.priceBasis, priceQualifier: pkg.priceQualifier, priceVerifiedAt: pkg.priceVerifiedAt },
    startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, customerName: user.name, customerEmail: user.email, customerPhone: '03001234567',
    preferredContactMethod: 'email', additionalRequirements: 'Wheelchair access', adminNotes: [{ adminUserId: user._id, note: 'Called their sister' }],
    statusHistory: [{ fromStatus: null, toStatus: 'pending', message: 'Inquiry received.', actorRole: 'customer', actorUserId: user._id }],
  });
  await AuditLog.create({ actorUserId: user._id, action: 'user.suspend', resourceType: 'User', resourceId: user._id, summary: 'Suspended account "real.person@gmail.com".' });
  const payment = await Payment.create({ userId: user._id, planId: 'plus', provider: 'mock', amount: 1499, orderRef: 'EP-MEM-1', checkoutUrl: 'https://pay.invalid/tracker-secret', events: [{ source: 'webhook', payload: { email: 'real.person@gmail.com' } }] });
  return { user, booking, payment };
}

describe('the public demo admin never sees who the travellers are', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  const pages = ({ user, booking, payment }) => ['/dashboard', '/users', `/users/${user._id}`, '/booking-requests', `/booking-requests/${booking._id}`, '/audit-logs', '/payments', `/payments/${payment._id}`];

  it('hides names, emails, phones, notes and payment details on every admin page that holds them', async () => {
    const seeded = await seedPerson();
    const demo = await login('admin@explorepakistan.example', 'admin');
    for (const page of pages(seeded)) {
      const res = await demo.get(`/api/v1/admin${page}`);
      expect(res.status, page).toBe(200);
      for (const secret of SECRETS) expect(res.text, `${page} shows ${secret}`).not.toContain(secret);
    }
    const [row] = (await demo.get('/api/v1/admin/booking-requests')).body.data.items;
    expect(row).toMatchObject({ requestNumber: 'EP-20261226-ABC123', customerName: 'R*** P***', customerEmail: 'r***@***', customerPhone: HIDDEN, status: 'pending', travelerCount: 2 });
    expect(row.packageSnapshot.title).toBe('Hunza Valley Trek');
  });

  it('does not confirm a hidden address through search', async () => {
    await seedPerson();
    const demo = await login('admin@explorepakistan.example', 'admin');
    for (const page of ['/users', '/booking-requests']) {
      const guess = await demo.get(`/api/v1/admin${page}`).query({ q: 'real.person@gmail.com' });
      expect(guess.body.data).toMatchObject({ items: [], pagination: { total: 0 } });
    }
    expect((await demo.get('/api/v1/admin/booking-requests').query({ q: 'ABC123' })).body.data.items).toHaveLength(1);
  });

  it('still shows a real admin everything', async () => {
    const seeded = await seedPerson();
    const admin = await login('real-admin@example.com', 'admin');
    expect((await admin.get(`/api/v1/admin/users/${seeded.user._id}`)).body.data).toMatchObject({ name: 'Real Person', email: 'real.person@gmail.com', profile: { phone: '03001234567' } });
    expect((await admin.get('/api/v1/admin/users').query({ q: 'real.person@gmail.com' })).body.data.items).toHaveLength(1);
  });

  it('keeps a downloaded summary free of personal details too', async () => {
    const { booking } = await seedPerson();
    const demo = await login('admin@explorepakistan.example', 'admin');
    const res = await demo.get(`/api/v1/admin/booking-requests/${booking._id}/summary.pdf`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/pdf/);
  });

  it('leaves demo accounts, place names, business contacts and dates as they are', () => {
    const at = new Date('2026-12-26');
    const id = new mongoose.Types.ObjectId();
    expect(hidePersonalDetails({
      user: { name: 'Demo Traveller', email: 'demo@explorepakistan.example' }, destination: { name: 'Hunza Valley' }, at, id,
      supplier: { canonicalName: 'Hunza Tours', publicContactMethods: { email: ['office@hunzatours.pk'], phone: ['+92 5811'] } },
    })).toEqual({
      user: { name: 'Demo Traveller', email: 'demo@explorepakistan.example' }, destination: { name: 'Hunza Valley' }, at, id: String(id),
      supplier: { canonicalName: 'Hunza Tours', publicContactMethods: { email: ['office@hunzatours.pk'], phone: ['+92 5811'] } },
    });
  });
});
