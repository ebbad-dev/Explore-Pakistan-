import { describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import { SupplierEnquiry } from '../src/modules/supplier-enquiries/supplierEnquiry.model.js';
import { toCustomerSupplierEnquiry } from '../src/modules/supplier-enquiries/supplierEnquiry.dto.js';

const rootKeys = [
  '_id', 'enquiryNumber', 'supplierSnapshot', 'sourceContext', 'startDate', 'endDate', 'travelerCount',
  'flexibleDates', 'customerName', 'customerEmail', 'preferredContactMethod', 'serviceRequirements',
  'status', 'statusHistory', 'createdAt', 'updatedAt',
];
const snapshotKeys = ['canonicalName', 'businessType', 'location', 'officialWebsite'];
const locationKeys = ['province', 'district', 'locality', 'destinationSlug'];
const contextKeys = ['tripId', 'destinationSlug'];
const historyKeys = ['fromStatus', 'toStatus', 'message', 'actorRole', 'createdAt'];
const timestamp = '2026-06-01T12:00:00.000Z';
const json = (value) => JSON.parse(JSON.stringify(value));

function fixture() {
  const userId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  return {
    _id: new mongoose.Types.ObjectId(), userId, supplierId: new mongoose.Types.ObjectId(),
    enquiryNumber: 'EQ-20260601-ABC123', idempotencyKey: 'private-key', __v: 2, future: 'private-root',
    supplierSnapshot: {
      canonicalName: 'Valley Tours', businessType: 'tour_operator', officialWebsite: 'https://valley.example.com',
      location: { province: 'Gilgit-Baltistan', district: 'Hunza', locality: 'Karimabad', destinationSlug: 'hunza', future: 'private-location' },
      future: 'private-snapshot', priceAmount: 999, currency: 'PKR', confirmation: { reference: 'private-reference' },
    },
    sourceContext: { tripId: new mongoose.Types.ObjectId(), destinationSlug: 'gilgit', future: 'private-context' },
    startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, flexibleDates: false,
    customerName: 'Traveler', customerEmail: 'traveler@example.com', customerPhone: 'private-phone',
    preferredContactMethod: 'email', serviceRequirements: 'Local guide.', status: 'acknowledged',
    statusHistory: [
      { fromStatus: null, toStatus: 'pending', message: '', actorRole: 'customer', actorUserId: userId, createdAt: new Date(timestamp), future: 'private-first' },
      { fromStatus: 'pending', toStatus: 'acknowledged', message: 'Checking dates.', actorRole: 'admin', actorUserId: adminId, createdAt: new Date(timestamp), future: 'private-second' },
    ],
    adminNotes: [{ adminUserId: adminId, note: 'private-note', createdAt: new Date(timestamp) }],
    supplierNotifications: [{ sentTo: 'private-address@example.com', sentAt: new Date(timestamp), sentByAdminId: adminId }],
    confirmation: { method: 'private-method' }, packageSnapshot: { priceAmount: 100 }, priceAmount: 100,
    createdAt: new Date(timestamp), updatedAt: new Date(timestamp),
  };
}

function expectKeys(value, keys) {
  expect(Object.keys(value).sort()).toEqual([...keys].sort());
}

describe('toCustomerSupplierEnquiry', () => {
  it('projects exact public fields from lean and hydrated records without mutation', () => {
    const source = fixture();
    const before = json(source);
    const doc = SupplierEnquiry.hydrate(source);
    const docBefore = json(doc);
    const result = toCustomerSupplierEnquiry(source);
    const actual = json(result);
    expect(json(toCustomerSupplierEnquiry(doc))).toEqual(actual);
    expect(json(source)).toEqual(before);
    expect(json(doc)).toEqual(docBefore);
    expect(doc.modifiedPaths()).toEqual([]);
    expect(result).not.toBe(source);
    expect(result.supplierSnapshot).not.toBe(source.supplierSnapshot);
    expect(result.supplierSnapshot.location).not.toBe(source.supplierSnapshot.location);
    expect(result.sourceContext).not.toBe(source.sourceContext);
    expect(result.statusHistory).not.toBe(source.statusHistory);
    expectKeys(result, rootKeys);
    expectKeys(result.supplierSnapshot, snapshotKeys);
    expectKeys(result.supplierSnapshot.location, locationKeys);
    expectKeys(result.sourceContext, contextKeys);
    expect(result.statusHistory).toHaveLength(2);
    result.statusHistory.forEach((entry, index) => {
      expectKeys(entry, historyKeys);
      expect(entry).not.toBe(source.statusHistory[index]);
    });
    expect(actual).toEqual({
      _id: String(source._id), enquiryNumber: 'EQ-20260601-ABC123',
      supplierSnapshot: {
        canonicalName: 'Valley Tours', businessType: 'tour_operator', officialWebsite: 'https://valley.example.com',
        location: { province: 'Gilgit-Baltistan', district: 'Hunza', locality: 'Karimabad', destinationSlug: 'hunza' },
      },
      sourceContext: { tripId: String(source.sourceContext.tripId), destinationSlug: 'gilgit' },
      startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, flexibleDates: false,
      customerName: 'Traveler', customerEmail: 'traveler@example.com', preferredContactMethod: 'email',
      serviceRequirements: 'Local guide.', status: 'acknowledged',
      statusHistory: [
        { fromStatus: null, toStatus: 'pending', message: '', actorRole: 'customer', createdAt: timestamp },
        { fromStatus: 'pending', toStatus: 'acknowledged', message: 'Checking dates.', actorRole: 'admin', createdAt: timestamp },
      ],
      createdAt: timestamp, updatedAt: timestamp,
    });
    expect(JSON.stringify(actual)).not.toContain('private-');
  });

  it('returns only scalar identifiers for populated references', () => {
    const source = fixture();
    const tripId = source.sourceContext.tripId;
    source._id = { _id: source._id, secret: 'private-id' };
    source.supplierId = { _id: source.supplierId, secret: 'private-supplier' };
    source.userId = { _id: source.userId, secret: 'private-user' };
    source.statusHistory[0].actorUserId = source.userId;
    for (const id of [tripId, String(tripId)]) {
      source.sourceContext.tripId = { _id: id, title: 'private-trip', userId: source.userId };
      const actual = toCustomerSupplierEnquiry(source);
      expect(actual._id).toBe(String(source._id._id));
      expect(actual.sourceContext).toEqual({ tripId: String(tripId), destinationSlug: 'gilgit' });
      expect(JSON.stringify(actual)).not.toContain('private-');
    }
    source.sourceContext.tripId = { title: 'private-trip' };
    expect(toCustomerSupplierEnquiry(source).sourceContext.tripId).toBeNull();
  });

  it('preserves empty values and handles missing legacy location, provenance and history', () => {
    const source = fixture();
    source.supplierSnapshot.location = undefined;
    source.supplierSnapshot.officialWebsite = '';
    source.statusHistory = [];
    for (const sourceContext of [undefined, null, {}, { tripId: null, destinationSlug: '' }]) {
      const actual = toCustomerSupplierEnquiry({ ...source, sourceContext });
      expect(actual.sourceContext).toEqual({ tripId: null, destinationSlug: '' });
      expect(actual.supplierSnapshot.location).toEqual({ province: '', district: '', locality: '', destinationSlug: '' });
      expect(actual.supplierSnapshot.officialWebsite).toBe('');
      expect(actual.statusHistory).toEqual([]);
      expect(actual.flexibleDates).toBe(false);
    }
    source.statusHistory = undefined;
    expect(toCustomerSupplierEnquiry(source).statusHistory).toEqual([]);
  });
});
