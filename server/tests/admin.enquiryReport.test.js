import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import mongoose from 'mongoose';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { BookingRequest } from '../src/modules/booking-requests/bookingRequest.model.js';
import { SupplierEnquiry } from '../src/modules/supplier-enquiries/supplierEnquiry.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';
import { csvCell, toCsv } from '../src/modules/reports/csv.js';
import { REPORT_MAX_ROWS } from '../src/modules/reports/report.controller.js';

const app = createApp();
const PATH = '/api/v1/admin/reports/enquiries.csv';
const RANGE = { from: '2026-03-01', to: '2026-03-31' };

async function signIn(role) {
  const email = `${role}@example.com`;
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  await User.create({ name: 'User', email, passwordHash, emailVerified: true, role });
  const agent = request.agent(app);
  const token = (await agent.get('/api/v1/auth/csrf-token')).body.data.csrfToken;
  await agent.post('/api/v1/auth/login').set('x-csrf-token', token).send({ email, password: 'password123' });
  return agent;
}

const PRIVATE = {
  userId: new mongoose.Types.ObjectId(),
  startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2,
  customerName: 'SENTINEL_NAME', customerEmail: 'sentinel@example.invalid', customerPhone: 'SENTINEL_PHONE',
  preferredContactMethod: 'email',
};
const adminNotes = () => [{ adminUserId: new mongoose.Types.ObjectId(), note: 'SENTINEL_NOTE' }];
const reference = (prefix) => `${prefix}-20260301-${new mongoose.Types.ObjectId().toHexString().slice(-6).toUpperCase()}`;

// createdAt is written through the driver so Mongoose timestamps cannot replace it.
async function backdate(Model, doc, createdAt) {
  await Model.collection.updateOne({ _id: doc._id }, { $set: { createdAt: new Date(createdAt) } });
  return doc;
}

async function booking({ createdAt = '2026-03-10T06:00:00.000Z', status = 'pending', title = 'Hunza Valley Trek', requestNumber = reference('EP') } = {}) {
  const doc = await BookingRequest.create({
    ...PRIVATE,
    requestNumber, status, adminNotes: adminNotes(), additionalRequirements: 'SENTINEL_FREETEXT',
    packageId: new mongoose.Types.ObjectId(),
    packageSnapshot: {
      slug: 'hunza-trek', title, operatorName: 'SENTINEL_OPERATOR', operatorSourceUrl: 'https://operator.example.com',
      priceAmount: 75000, currency: 'PKR', priceBasis: 'not-stated', priceQualifier: 'starting-from', priceVerifiedAt: new Date('2026-01-01'),
    },
  });
  return backdate(BookingRequest, doc, createdAt);
}

async function enquiry({ createdAt = '2026-03-11T06:00:00.000Z', status = 'pending', enquiryNumber = reference('EQ') } = {}) {
  const doc = await SupplierEnquiry.create({
    ...PRIVATE,
    enquiryNumber, status, adminNotes: adminNotes(), serviceRequirements: 'SENTINEL_FREETEXT',
    supplierId: new mongoose.Types.ObjectId(),
    supplierSnapshot: { canonicalName: 'SENTINEL_SUPPLIER', businessType: 'tour_operator' },
  });
  return backdate(SupplierEnquiry, doc, createdAt);
}

const dataLines = (res) => res.text.replace(/^\uFEFF/, '').split('\r\n').slice(1).filter(Boolean);

describe('CSV writer', () => {
  it('quotes every field and doubles embedded quotes, keeping commas and line breaks inside the cell', () => {
    expect(csvCell('a,"b"\r\nc')).toBe('"a,""b""\r\nc"');
    expect(toCsv([['x', 2], [null, undefined]])).toBe('"x","2"\r\n"",""\r\n');
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '  =1', '\t=1', '\r=1', '\n=1', '\uFF1D1', '\tplain'])(
    'neutralises the spreadsheet formula lead in %j',
    (value) => { expect(csvCell(value).startsWith('"\'')).toBe(true); },
  );

  it('leaves ordinary text and numbers unchanged', () => {
    expect(csvCell('2026-07-01')).toBe('"2026-07-01"');
    expect(csvCell('EP-20260301-ABC123')).toBe('"EP-20260301-ABC123"');
    expect(csvCell(2)).toBe('"2"');
  });
});

describe('GET /admin/reports/enquiries.csv', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await BookingRequest.init(); await SupplierEnquiry.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('rejects signed-out callers with 401 and non-admins with 403, returning no CSV', async () => {
    await booking();
    const guest = await request(app).get(PATH).query(RANGE);
    expect(guest.status).toBe(401);
    const traveller = await (await signIn('traveler')).get(PATH).query(RANGE);
    expect(traveller.status).toBe(403);
    for (const res of [guest, traveller]) expect(res.headers['content-type']).not.toMatch(/csv/);
  });

  it('returns both record types in submission order, uncached, with only the allowed fields', async () => {
    const b = await booking();
    const e = await enquiry();
    const res = await (await signIn('admin')).get(PATH).query(RANGE);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/csv/);
    expect(res.headers['cache-control']).toBe('no-store, private');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.headers['x-report-row-count']).toBe('2');

    const lines = dataLines(res);
    expect(lines[0]).toBe(`"Booking inquiry","${b.requestNumber}","Pending","2026-03-10T11:00:00+05:00","2026-07-01","2026-07-06","No","2","Hunza Valley Trek"`);
    expect(lines[1]).toContain(`"Supplier enquiry","${e.enquiryNumber}"`);
    expect(lines[1]).toContain('"tour_operator"');
    expect(res.text).toContain('Submitted at (Asia/Karachi, UTC+05:00)');
    expect(res.text).not.toMatch(/SENTINEL|sentinel/);
    for (const id of [b._id, e._id, b.userId, b.packageId, e.supplierId]) expect(res.text).not.toContain(String(id));
  });

  it('uses Pakistan calendar days for both ends of the range', async () => {
    const first = await booking({ createdAt: '2026-02-28T19:00:00.000Z' }); // 00:00 on 1 March in Pakistan
    const last = await booking({ createdAt: '2026-03-31T18:59:59.999Z' }); // 23:59:59.999 on 31 March
    const before = await booking({ createdAt: '2026-02-28T18:59:59.999Z' });
    const after = await booking({ createdAt: '2026-03-31T19:00:00.000Z' });
    const res = await (await signIn('admin')).get(PATH).query(RANGE);

    expect(dataLines(res)).toHaveLength(2);
    expect(res.text).toContain(first.requestNumber);
    expect(res.text).toContain(last.requestNumber);
    expect(res.text).not.toContain(before.requestNumber);
    expect(res.text).not.toContain(after.requestNumber);
  });

  it('filters by record type and status', async () => {
    await booking({ status: 'confirmed' });
    await booking({ status: 'cancelled' });
    await enquiry({ status: 'cancelled' });
    await enquiry({ status: 'closed' });
    const agent = await signIn('admin');
    const count = async (query) => dataLines(await agent.get(PATH).query({ ...RANGE, ...query })).length;

    expect(await count({})).toBe(4);
    expect(await count({ type: 'booking' })).toBe(2);
    expect(await count({ type: 'supplier' })).toBe(2);
    expect(await count({ status: 'cancelled' })).toBe(2);
    expect(await count({ status: 'confirmed' })).toBe(1);
    expect(await count({ type: 'supplier', status: 'closed' })).toBe(1);
  });

  it('neutralises a formula stored in an exported field', async () => {
    await booking({ title: '=HYPERLINK("https://evil.example","open")' });
    const res = await (await signIn('admin')).get(PATH).query(RANGE);
    expect(res.text).toContain('"\'=HYPERLINK(""https://evil.example"",""open"")"');
  });

  it('returns a header-only file when nothing matches', async () => {
    const res = await (await signIn('admin')).get(PATH).query(RANGE);
    expect(res.status).toBe(200);
    expect(res.headers['x-report-row-count']).toBe('0');
    expect(dataLines(res)).toHaveLength(0);
    expect(res.text).toContain('"Reference"');
  });

  it('rejects missing, impossible, reversed or over-long ranges and unknown or mismatched filters', async () => {
    const agent = await signIn('admin');
    const bad = [
      {}, { from: '2026-03-01' }, { to: '2026-03-31' },
      { from: '2026-02-30', to: '2026-03-31' }, { from: '01-03-2026', to: '2026-03-31' },
      { from: '2026-03-31', to: '2026-03-01' }, { from: '2025-01-01', to: '2026-03-01' },
      { ...RANGE, type: 'payments' }, { ...RANGE, status: 'unknown' },
      { ...RANGE, type: 'supplier', status: 'confirmed' }, { ...RANGE, type: 'booking', status: 'closed' },
      { ...RANGE, limit: '10' },
    ];
    for (const query of bad) {
      const res = await agent.get(PATH).query(query);
      expect(res.status, JSON.stringify(query)).toBe(400);
      expect(res.headers['cache-control']).toBe('no-store, private');
    }
    // 366 inclusive days is the largest accepted range.
    expect((await agent.get(PATH).query({ from: '2025-03-01', to: '2026-03-01' })).status).toBe(200);
  });

  it('refuses, rather than truncates, a report over the row limit', async () => {
    await BookingRequest.collection.insertMany(Array.from({ length: REPORT_MAX_ROWS + 1 }, (_, i) => ({
      userId: PRIVATE.userId, requestNumber: `EP-BULK-${i}`, status: 'pending', createdAt: new Date('2026-03-10T06:00:00.000Z'),
    })));
    const res = await (await signIn('admin')).get(PATH).query(RANGE);
    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.headers['content-type']).not.toMatch(/csv/);
  }, 60_000);

  it('does not change records or write audit entries', async () => {
    const b = await booking();
    const agent = await signIn('admin');
    const before = await BookingRequest.findById(b._id).lean();
    const audits = await AuditLog.countDocuments();

    expect((await agent.get(PATH).query(RANGE)).status).toBe(200);

    expect(await BookingRequest.findById(b._id).lean()).toEqual(before);
    expect(await AuditLog.countDocuments()).toBe(audits);
  });
});
