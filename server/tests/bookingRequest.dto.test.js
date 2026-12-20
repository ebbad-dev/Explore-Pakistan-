import { describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import { BookingRequest } from '../src/modules/booking-requests/bookingRequest.model.js';
import { toCustomerBookingRequest } from '../src/modules/booking-requests/bookingRequest.dto.js';

const rootKeys = [
  '_id', 'requestNumber', 'packageSnapshot', 'startDate', 'endDate', 'travelerCount', 'flexibleDates',
  'customerName', 'customerEmail', 'preferredContactMethod', 'additionalRequirements', 'status',
  'statusHistory', 'confirmation', 'createdAt', 'updatedAt',
];
const snapshotKeys = [
  'slug', 'title', 'operatorName', 'operatorSourceUrl', 'destinationSlugs', 'durationLabel',
  'priceAmount', 'currency', 'priceBasis', 'priceQualifier', 'priceVerifiedAt',
];
const historyKeys = ['fromStatus', 'toStatus', 'message', 'actorRole', 'createdAt'];
const confirmationKeys = ['method', 'confirmedAt'];
const timestamp = '2026-06-01T12:00:00.000Z';
const json = (value) => JSON.parse(JSON.stringify(value));

function fixture() {
  const userId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  return {
    _id: new mongoose.Types.ObjectId(), userId, packageId: new mongoose.Types.ObjectId(),
    requestNumber: 'EP-20260601-ABC123', idempotencyKey: 'private-key', __v: 2, future: 'private-root',
    packageSnapshot: {
      slug: 'hunza-trek', title: 'Hunza Trek', operatorName: 'Valley Tours',
      operatorSourceUrl: 'https://operator.example.com', destinationSlugs: ['hunza', 'gilgit'],
      durationLabel: '', priceAmount: 75000, currency: 'PKR', priceBasis: 'per-person',
      priceQualifier: 'starting-from', priceVerifiedAt: new Date(timestamp), future: 'private-snapshot',
    },
    startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, flexibleDates: false,
    customerName: 'Traveler', customerEmail: 'traveler@example.com', customerPhone: 'private-phone',
    preferredContactMethod: 'email', additionalRequirements: '', status: 'confirmed',
    statusHistory: [
      { fromStatus: null, toStatus: 'pending', message: '', actorRole: 'customer', actorUserId: userId, createdAt: new Date(timestamp), future: 'private-first' },
      { fromStatus: 'operator_contacted', toStatus: 'confirmed', message: 'Dates confirmed.', actorRole: 'admin', actorUserId: adminId, createdAt: new Date(timestamp), future: 'private-second' },
    ],
    adminNotes: [{ adminUserId: adminId, note: 'private-note', createdAt: new Date(timestamp) }],
    confirmation: {
      method: 'operator-portal', confirmedAt: new Date(timestamp), recordedByAdminId: adminId,
      reference: 'private-reference', internalExplanation: 'private-evidence', future: 'private-confirmation',
    },
    createdAt: new Date(timestamp), updatedAt: new Date(timestamp),
  };
}

function expectKeys(value, keys) {
  expect(Object.keys(value).sort()).toEqual([...keys].sort());
}

describe('toCustomerBookingRequest', () => {
  it('projects exact public fields from lean and hydrated records without mutation', () => {
    const source = fixture();
    const before = json(source);
    const doc = BookingRequest.hydrate(source);
    const docBefore = json(doc);
    const result = toCustomerBookingRequest(source);
    const actual = json(result);
    expect(json(toCustomerBookingRequest(doc))).toEqual(actual);
    expect(json(source)).toEqual(before);
    expect(json(doc)).toEqual(docBefore);
    expect(doc.modifiedPaths()).toEqual([]);
    expect(result).not.toBe(source);
    expect(result.packageSnapshot).not.toBe(source.packageSnapshot);
    expect(result.packageSnapshot.destinationSlugs).not.toBe(source.packageSnapshot.destinationSlugs);
    expect(result.confirmation).not.toBe(source.confirmation);
    expect(result.statusHistory).not.toBe(source.statusHistory);
    expectKeys(result, rootKeys);
    expectKeys(result.packageSnapshot, snapshotKeys);
    expectKeys(result.confirmation, confirmationKeys);
    expect(result.statusHistory).toHaveLength(2);
    result.statusHistory.forEach((entry, index) => {
      expectKeys(entry, historyKeys);
      expect(entry).not.toBe(source.statusHistory[index]);
    });
    expect(actual).toEqual({
      _id: String(source._id), requestNumber: 'EP-20260601-ABC123',
      packageSnapshot: {
        slug: 'hunza-trek', title: 'Hunza Trek', operatorName: 'Valley Tours',
        operatorSourceUrl: 'https://operator.example.com', destinationSlugs: ['hunza', 'gilgit'],
        durationLabel: '', priceAmount: 75000, currency: 'PKR', priceBasis: 'per-person',
        priceQualifier: 'starting-from', priceVerifiedAt: timestamp,
      },
      startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, flexibleDates: false,
      customerName: 'Traveler', customerEmail: 'traveler@example.com', preferredContactMethod: 'email',
      additionalRequirements: '', status: 'confirmed',
      statusHistory: [
        { fromStatus: null, toStatus: 'pending', message: '', actorRole: 'customer', createdAt: timestamp },
        { fromStatus: 'operator_contacted', toStatus: 'confirmed', message: 'Dates confirmed.', actorRole: 'admin', createdAt: timestamp },
      ],
      confirmation: { method: 'operator-portal', confirmedAt: timestamp }, createdAt: timestamp, updatedAt: timestamp,
    });
    expect(JSON.stringify(actual)).not.toContain('private-');
  });

  it('hides retained confirmation for every other state and handles missing evidence', () => {
    const source = fixture();
    for (const status of ['pending', 'under_review', 'operator_contacted', 'awaiting_customer', 'declined', 'cancelled']) {
      expect(toCustomerBookingRequest({ ...source, status }).confirmation).toBeNull();
    }
    for (const confirmation of [null, undefined]) {
      expect(toCustomerBookingRequest({ ...source, confirmation }).confirmation).toBeNull();
    }
  });

  it('handles empty legacy fields and never forwards populated references or non-string slugs', () => {
    const source = fixture();
    source._id = { _id: source._id, secret: 'private-id' };
    source.userId = { _id: source.userId, secret: 'private-user' };
    source.packageId = { _id: source.packageId, secret: 'private-package' };
    source.statusHistory[0].actorUserId = source.userId;
    source.packageSnapshot.destinationSlugs.push({ secret: 'private-slug' });
    const actual = toCustomerBookingRequest(source);
    expect(actual._id).toBe(String(source._id._id));
    expect(actual.packageSnapshot.destinationSlugs).toEqual(['hunza', 'gilgit']);
    expect(JSON.stringify(actual)).not.toContain('private-');
    source.packageSnapshot.destinationSlugs = undefined;
    source.statusHistory = [];
    expect(toCustomerBookingRequest(source).statusHistory).toEqual([]);
    expect(toCustomerBookingRequest(source).packageSnapshot.destinationSlugs).toEqual([]);
    source.statusHistory = undefined;
    expect(toCustomerBookingRequest(source).statusHistory).toEqual([]);
  });
});
