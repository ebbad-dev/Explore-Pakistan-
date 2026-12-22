import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Supplier } from '../src/modules/suppliers/supplier.model.js';
import { SupplierEnquiry } from '../src/modules/supplier-enquiries/supplierEnquiry.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';
import { getEmailProvider } from '../src/services/email/index.js';

const app = createApp();

describe('Admin supplier notification safeguards', () => {
  let agent;
  let csrf;
  let admin;
  let send;

  beforeAll(async () => {
    await startTestDb();
    await User.init(); await Supplier.init(); await SupplierEnquiry.init();
  }, 180_000);
  afterAll(async () => { await stopTestDb(); });

  beforeEach(async () => {
    await clearTestDb();
    const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
    admin = await User.create({
      name: 'Admin', email: 'admin@example.com', passwordHash, emailVerified: true, role: 'admin',
    });
    agent = request.agent(app);
    csrf = (await agent.get('/api/v1/auth/csrf-token')).body.data.csrfToken;
    await agent.post('/api/v1/auth/login').set('x-csrf-token', csrf).send({ email: 'admin@example.com', password: 'password123' });
    csrf = (await agent.get('/api/v1/auth/csrf-token')).body.data.csrfToken;
    send = vi.spyOn(getEmailProvider(), 'sendEmail');
  });
  afterEach(() => { vi.restoreAllMocks(); });

  async function createEnquiry({ status = 'pending', emails = ['supplier@example.com'] } = {}) {
    const supplier = await Supplier.create({
      canonicalName: 'Valley Tours', businessType: 'tour_operator', publicContactMethods: { email: emails },
    });
    return SupplierEnquiry.create({
      userId: admin._id, supplierId: supplier._id, status, enquiryNumber: 'EQ-20260101-ABC123',
      supplierSnapshot: { canonicalName: 'Valley Tours', businessType: 'tour_operator' },
      startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2,
      customerName: 'Traveler', customerEmail: 'traveler@example.com',
      preferredContactMethod: 'email', serviceRequirements: 'Guide.',
    });
  }

  const notify = (enquiry) => agent.post(`/api/v1/admin/supplier-enquiries/${enquiry._id}/notify-supplier`).set('x-csrf-token', csrf).send({});
  const stored = (enquiry) => SupplierEnquiry.findById(enquiry._id).lean();

  it.each([
    ['a closed enquiry', { status: 'closed' }],
    ['a cancelled enquiry', { status: 'cancelled' }],
    ['a supplier with no sourced email', { emails: [] }],
    ['a supplier with only a blank email', { emails: ['   '] }],
  ])('rejects %s before sending', async (_label, options) => {
    const enquiry = await createEnquiry(options);
    expect((await notify(enquiry)).status).toBe(409);
    expect(send).not.toHaveBeenCalled();
    const after = await stored(enquiry);
    expect(after.supplierNotifications).toHaveLength(0);
    expect(after.supplierNotificationClaim).toBeUndefined();
  });

  it('rejects a repeat after acceptance and releases the claim', async () => {
    const enquiry = await createEnquiry();
    expect((await notify(enquiry)).status).toBe(200);
    expect((await notify(enquiry)).status).toBe(409);
    expect(send).toHaveBeenCalledTimes(1);
    const after = await stored(enquiry);
    expect(after.supplierNotifications).toHaveLength(1);
    expect(after.supplierNotificationClaim).toBeUndefined();
    expect(await AuditLog.countDocuments({ action: 'supplierEnquiry.notify-supplier' })).toBe(1);
  });

  it('sends once for concurrent requests and records nothing before acceptance', async () => {
    const enquiry = await createEnquiry();
    let accept;
    send.mockImplementation(() => new Promise((resolve) => { accept = resolve; }));

    // .then() starts each request now, while the provider is still pending.
    const statuses = [];
    const requests = Array.from({ length: 5 }, () => notify(enquiry).then((res) => { statuses.push(res.status); }));
    await vi.waitFor(() => expect(statuses).toHaveLength(4), { timeout: 10_000 });
    expect(statuses).toEqual([409, 409, 409, 409]);

    const during = await stored(enquiry);
    expect(during.supplierNotifications).toHaveLength(0);
    expect(during.supplierNotificationClaim).toBeDefined();

    accept({ id: 'test-1', provider: 'mock' });
    await Promise.all(requests);
    expect(statuses.at(-1)).toBe(200);
    expect(send).toHaveBeenCalledTimes(1);
    expect((await stored(enquiry)).supplierNotifications).toHaveLength(1);
  });

  it('fails closed when acceptance is unconfirmed: no record, no success audit, no resend', async () => {
    const enquiry = await createEnquiry();
    send.mockRejectedValueOnce(new Error('timeout after upload'));

    const failed = await notify(enquiry);
    expect(failed.status).toBe(500);
    expect(failed.body.message).toContain('may or may not have been sent');
    expect(failed.body.message).not.toContain('timeout');

    expect((await notify(enquiry)).status).toBe(409);
    expect(send).toHaveBeenCalledTimes(1);
    const after = await stored(enquiry);
    expect(after.supplierNotifications).toHaveLength(0);
    expect(after.supplierNotificationClaim.claimedByAdminId).toEqual(admin._id);
    expect(after.updatedAt).toEqual(enquiry.updatedAt);
    expect(await AuditLog.countDocuments({ action: 'supplierEnquiry.notify-supplier' })).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'supplierEnquiry.notify-supplier-unconfirmed' })).toBe(1);

    // The claim is internal and never reaches the customer view.
    const customerView = await agent.get(`/api/v1/supplier-enquiries/${enquiry._id}`);
    expect(customerView.status).toBe(200);
    expect(customerView.body.data.supplierNotificationClaim).toBeUndefined();
  });

  it('keeps blocking resends when the provider accepted but recording failed', async () => {
    const enquiry = await createEnquiry();
    vi.spyOn(SupplierEnquiry, 'findByIdAndUpdate').mockRejectedValueOnce(new Error('write failed'));

    expect((await notify(enquiry)).status).toBe(500);
    expect((await notify(enquiry)).status).toBe(409);
    expect(send).toHaveBeenCalledTimes(1);
    expect((await stored(enquiry)).supplierNotifications).toHaveLength(0);
  });

  it('takes no claim when email is not configured, so a later attempt can proceed', async () => {
    const enquiry = await createEnquiry();
    const provider = getEmailProvider();
    const { name } = provider;
    provider.name = 'unavailable';
    try {
      expect((await notify(enquiry)).status).toBe(503);
    } finally {
      provider.name = name;
    }
    expect(send).not.toHaveBeenCalled();
    expect((await stored(enquiry)).supplierNotificationClaim).toBeUndefined();
    expect((await notify(enquiry)).status).toBe(200);
  });
});
