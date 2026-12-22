import crypto from 'node:crypto';
import mongoose from 'mongoose';

const { Schema } = mongoose;

// Deliberately NO 'confirmed' status, and no confirmation sub-schema at
// all — unlike server/src/modules/booking-requests/bookingRequest.model.js
// (which legitimately reaches a real 'confirmed' state once an admin
// records genuine operator-confirmation evidence against a sourced
// package price), a Supplier has no price, no availability calendar and
// no booking integration in this system (see supplier.model.js — it has
// no price field at all). An enquiry to a supplier is a traveller asking
// Explore Pakistan to pass along interest; this project has no way to
// turn that into a real reservation, and the brief is explicit that an
// enquiry must never be presented as one. 'supplier_contacted' records
// only that an admin manually reached out — never that the supplier
// agreed to anything.
export const SUPPLIER_ENQUIRY_STATUS_IDS = ['pending', 'acknowledged', 'supplier_contacted', 'closed', 'cancelled'];
export const CONTACT_METHOD_IDS = ['email', 'phone', 'whatsapp'];

export const SUPPLIER_ENQUIRY_STATUS_TRANSITIONS = {
  pending: ['acknowledged', 'closed', 'cancelled'],
  acknowledged: ['supplier_contacted', 'closed', 'cancelled'],
  supplier_contacted: ['closed', 'cancelled'],
  closed: [],
  cancelled: [],
};

// A customer may withdraw their own enquiry at any point before it's
// closed — there's no "confirmed" state here to carve out an exception
// for, unlike BookingRequest's CUSTOMER_CANCELLABLE_STATUSES.
export const CUSTOMER_CANCELLABLE_STATUSES = ['pending', 'acknowledged', 'supplier_contacted'];

export function generateEnquiryNumber() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `EQ-${date}-${suffix}`;
}

// Resolved and written by the server from the real Supplier document —
// never trusted from the client (same pattern as BookingRequest's
// packageSnapshot). Deliberately mirrors supplier.controller.js's
// toPublicSupplier projection: no internalNotes, no moderationState, no
// raw evidenceRefs — an enquiry snapshot is no less sensitive than the
// public listing it was made from.
const supplierSnapshotSchema = new Schema(
  {
    canonicalName: { type: String, required: true },
    businessType: { type: String, required: true },
    location: {
      province: { type: String, default: '' },
      district: { type: String, default: '' },
      locality: { type: String, default: '' },
      destinationSlug: { type: String, default: '' },
    },
    officialWebsite: { type: String, default: '' },
  },
  { _id: false },
);

// Optional provenance: which trip (if any) this enquiry was sent from, and
// which of that trip's stops prompted it. Never required, and never used
// to infer anything about the trip itself from the enquiry side — this is
// metadata for the admin/customer views, not a hard relationship. A tripId
// here always belongs to the same userId (enforced in the controller).
const sourceContextSchema = new Schema(
  {
    tripId: { type: Schema.Types.ObjectId, ref: 'Trip', default: null },
    destinationSlug: { type: String, default: '' },
  },
  { _id: false },
);

const statusHistoryEntrySchema = new Schema(
  {
    fromStatus: { type: String, enum: SUPPLIER_ENQUIRY_STATUS_IDS, default: null },
    toStatus: { type: String, enum: SUPPLIER_ENQUIRY_STATUS_IDS, required: true },
    message: { type: String, default: '', maxlength: 500 },
    actorRole: { type: String, enum: ['customer', 'admin', 'system'], required: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

// Private — never selected into any customer-facing response.
const adminNoteSchema = new Schema(
  {
    adminUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    note: { type: String, required: true, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

// Records only that an admin manually sent an email to the supplier's own
// sourced contact address — never that the supplier replied, agreed, or
// confirmed anything. See supplierEnquiry.controller.js's notifySupplier.
const supplierNotificationSchema = new Schema(
  {
    sentTo: { type: String, required: true },
    sentAt: { type: Date, required: true },
    sentByAdminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { _id: false },
);

// Private, admin-only. Present while a supplier notification is in flight,
// or afterwards if its outcome was never confirmed; either way it blocks
// another send. Removed once provider acceptance has been recorded.
const supplierNotificationClaimSchema = new Schema(
  {
    claimedAt: { type: Date, required: true },
    claimedByAdminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { _id: false },
);

const supplierEnquirySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    enquiryNumber: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, default: null },

    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true },
    supplierSnapshot: { type: supplierSnapshotSchema, required: true },
    sourceContext: { type: sourceContextSchema, default: () => ({}) },

    startDate: { type: String, required: true }, // 'YYYY-MM-DD', same convention as Trip/BookingRequest
    endDate: { type: String, required: true },
    travelerCount: { type: Number, required: true, min: 1, max: 50 },
    flexibleDates: { type: Boolean, default: false },

    customerName: { type: String, required: true, trim: true },
    customerEmail: { type: String, required: true, trim: true, lowercase: true },
    customerPhone: { type: String, default: '', trim: true },
    preferredContactMethod: { type: String, enum: CONTACT_METHOD_IDS, required: true },
    serviceRequirements: { type: String, required: true, trim: true, maxlength: 1000 },

    status: { type: String, enum: SUPPLIER_ENQUIRY_STATUS_IDS, default: 'pending' },
    statusHistory: { type: [statusHistoryEntrySchema], default: [], validate: (v) => v.length <= 50 },
    adminNotes: { type: [adminNoteSchema], default: [], validate: (v) => v.length <= 100 },
    supplierNotifications: { type: [supplierNotificationSchema], default: [], validate: (v) => v.length <= 20 },
    supplierNotificationClaim: { type: supplierNotificationClaimSchema }, // absent unless claimed
  },
  { timestamps: true },
);

supplierEnquirySchema.index({ userId: 1, createdAt: -1 });
supplierEnquirySchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);
supplierEnquirySchema.index({ status: 1, createdAt: -1 });
supplierEnquirySchema.index({ supplierId: 1 });
supplierEnquirySchema.index({ customerEmail: 'text', customerName: 'text', enquiryNumber: 'text' });

supplierEnquirySchema.pre('validate', function enforceDateOrder() {
  if (this.startDate && this.endDate && this.startDate > this.endDate) {
    throw new Error('startDate cannot be after endDate');
  }
});

export const SupplierEnquiry = mongoose.model('SupplierEnquiry', supplierEnquirySchema);
