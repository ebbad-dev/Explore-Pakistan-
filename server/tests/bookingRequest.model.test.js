import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import {
  BookingRequest, BOOKING_STATUS_TRANSITIONS, generateRequestNumber,
} from '../src/modules/booking-requests/bookingRequest.model.js';

function validRequestFields(overrides = {}) {
  return {
    userId: new mongoose.Types.ObjectId(),
    requestNumber: generateRequestNumber(),
    packageId: new mongoose.Types.ObjectId(),
    packageSnapshot: {
      slug: 'fixture-pkg', title: 'Fixture package', operatorName: 'Real Operator',
      operatorSourceUrl: 'https://real-operator.example.com', destinationSlugs: ['hunza'],
      durationLabel: '5 days', priceAmount: 50000, currency: 'PKR',
      priceBasis: 'per-person', priceQualifier: 'starting-from', priceVerifiedAt: new Date('2026-01-01'),
    },
    startDate: '2026-06-01', endDate: '2026-06-05', travelerCount: 2,
    customerName: 'Traveler One', customerEmail: 'traveler@example.com',
    preferredContactMethod: 'email',
    ...overrides,
  };
}

describe('BookingRequest model', () => {
  beforeAll(async () => { await startTestDb(); await BookingRequest.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('creates a request with sensible defaults', async () => {
    const req = await BookingRequest.create(validRequestFields());
    expect(req.status).toBe('pending');
    expect(req.flexibleDates).toBe(false);
    expect(req.idempotencyKey).toBeNull();
    expect(req.statusHistory).toEqual([]);
    expect(req.adminNotes).toEqual([]);
    expect(req.confirmation).toBeNull();
  });

  it('requires userId, packageId, packageSnapshot, dates, travelerCount, customer fields', async () => {
    await expect(BookingRequest.create({})).rejects.toThrow();
  });

  it('rejects an end date before the start date', async () => {
    await expect(BookingRequest.create(validRequestFields({ startDate: '2026-06-10', endDate: '2026-06-05' }))).rejects.toThrow();
  });

  it('rejects an invalid preferredContactMethod or status', async () => {
    await expect(BookingRequest.create(validRequestFields({ preferredContactMethod: 'carrier-pigeon' }))).rejects.toThrow();
    const req = new BookingRequest(validRequestFields());
    req.status = 'not-a-real-status';
    await expect(req.validate()).rejects.toThrow();
  });

  it('rejects travelerCount outside 1-50', async () => {
    await expect(BookingRequest.create(validRequestFields({ travelerCount: 0 }))).rejects.toThrow();
    await expect(BookingRequest.create(validRequestFields({ travelerCount: 51 }))).rejects.toThrow();
  });

  it('enforces a unique requestNumber', async () => {
    const shared = generateRequestNumber();
    await BookingRequest.create(validRequestFields({ requestNumber: shared }));
    await expect(BookingRequest.create(validRequestFields({ requestNumber: shared, userId: new mongoose.Types.ObjectId() }))).rejects.toThrow();
  });

  it('enforces a unique idempotencyKey only per-user, and only when present', async () => {
    const userId = new mongoose.Types.ObjectId();
    await BookingRequest.create(validRequestFields({ userId, idempotencyKey: 'key-1' }));
    // Same user, same key -> rejected.
    await expect(BookingRequest.create(validRequestFields({ userId, idempotencyKey: 'key-1' }))).rejects.toThrow();
    // Different user, same key -> allowed (key uniqueness is per-user).
    await expect(BookingRequest.create(validRequestFields({ userId: new mongoose.Types.ObjectId(), idempotencyKey: 'key-1' }))).resolves.toBeTruthy();
    // Same user, no key (null) -> never collides with anything, including another null.
    await expect(BookingRequest.create(validRequestFields({ userId }))).resolves.toBeTruthy();
    await expect(BookingRequest.create(validRequestFields({ userId }))).resolves.toBeTruthy();
  });

  it('exports a transition matrix with every status as a key, terminal statuses having no transitions', () => {
    for (const status of ['pending', 'under_review', 'operator_contacted', 'awaiting_customer', 'confirmed', 'declined', 'cancelled']) {
      expect(BOOKING_STATUS_TRANSITIONS).toHaveProperty(status);
    }
    expect(BOOKING_STATUS_TRANSITIONS.declined).toEqual([]);
    expect(BOOKING_STATUS_TRANSITIONS.cancelled).toEqual([]);
    expect(BOOKING_STATUS_TRANSITIONS.confirmed).toEqual(['cancelled']);
  });

  it('generates a unique-looking, readable request number', () => {
    const a = generateRequestNumber();
    const b = generateRequestNumber();
    expect(a).toMatch(/^EP-\d{8}-[0-9A-F]{6}$/);
    expect(a).not.toBe(b);
  });

  it('never allows statusHistory or adminNotes to carry anything but the defined subdocument shape', async () => {
    const req = await BookingRequest.create(validRequestFields());
    req.statusHistory.push({ toStatus: 'under_review', actorRole: 'admin', message: 'Reviewing now.' });
    await req.save();
    expect(req.statusHistory[0].fromStatus).toBeNull();
    expect(req.statusHistory[0].toStatus).toBe('under_review');

    req.adminNotes.push({ adminUserId: new mongoose.Types.ObjectId(), note: 'Called operator, no answer yet.' });
    await req.save();
    expect(req.adminNotes[0].note).toBe('Called operator, no answer yet.');
  });
});
