import crypto from 'node:crypto';
import mongoose from 'mongoose';

const { Schema } = mongoose;

export const BOOKING_STATUS_IDS = [
  'pending', 'under_review', 'operator_contacted', 'awaiting_customer', 'confirmed', 'declined', 'cancelled',
];
export const CONTACT_METHOD_IDS = ['email', 'phone', 'whatsapp'];
export const CONFIRMATION_METHOD_IDS = ['operator-phone', 'operator-email', 'operator-portal', 'other-verifiable'];

// Server-side-only transition matrix (brief §8) — the frontend/admin UI never
// assigns an arbitrary status; every change is checked against this before
// being written. `confirmed` can only go to `cancelled` (the brief's
// "authorized administrative cancellation workflow" — still just a normal
// admin status change, but gated by requiring a reason, enforced in the
// controller, not the schema). `declined`/`cancelled` are terminal.
export const BOOKING_STATUS_TRANSITIONS = {
  pending: ['under_review', 'cancelled', 'declined'],
  under_review: ['operator_contacted', 'awaiting_customer', 'declined', 'cancelled'],
  operator_contacted: ['awaiting_customer', 'confirmed', 'declined', 'cancelled'],
  awaiting_customer: ['under_review', 'confirmed', 'declined', 'cancelled'],
  confirmed: ['cancelled'],
  declined: [],
  cancelled: [],
};

// A customer may cancel their own request directly in any of these
// statuses. `confirmed` is deliberately excluded here even though the
// transition matrix above allows confirmed -> cancelled — the brief is
// explicit that once a genuine operator confirmation is recorded,
// cancellation must go through the authorized administrative workflow,
// never a customer's own self-service action.
export const CUSTOMER_CANCELLABLE_STATUSES = ['pending', 'under_review', 'operator_contacted', 'awaiting_customer'];

// A short, human-readable reference shown to the customer and used for
// admin search — not a secret, so collision resistance (not
// unguessability) is what matters; the schema's unique index is the real
// guarantee, this is just "make a collision astronomically unlikely on the
// first try".
export function generateRequestNumber() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `EP-${date}-${suffix}`;
}

// Everything the customer-facing and admin UIs need to display about the
// package *as it was when the inquiry was submitted* — resolved and written
// by the server from the real Package document (never trusted from the
// client, brief §5). Stays correct even if the live package is later
// edited, unpublished, or deleted.
const packageSnapshotSchema = new Schema(
  {
    slug: { type: String, required: true },
    title: { type: String, required: true },
    operatorName: { type: String, required: true },
    operatorSourceUrl: { type: String, required: true },
    destinationSlugs: { type: [String], default: [] },
    durationLabel: { type: String, default: '' },
    priceAmount: { type: Number, required: true },
    currency: { type: String, required: true },
    priceBasis: { type: String, required: true },
    priceQualifier: { type: String, required: true },
    priceVerifiedAt: { type: Date, required: true },
  },
  { _id: false },
);

// Customer-visible — never contains anything from adminNotes. `message` is
// the public explanation shown in "My Travel Inquiries" (brief §10/§15).
const statusHistoryEntrySchema = new Schema(
  {
    fromStatus: { type: String, enum: BOOKING_STATUS_IDS, default: null },
    toStatus: { type: String, enum: BOOKING_STATUS_IDS, required: true },
    message: { type: String, default: '', maxlength: 500 },
    actorRole: { type: String, enum: ['customer', 'admin', 'system'], required: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

// Private — never selected into any customer-facing response (brief §10:
// "Never expose private administrative notes in customer-facing APIs").
const adminNoteSchema = new Schema(
  {
    adminUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    note: { type: String, required: true, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

// Set only when an administrator explicitly records genuine operator
// confirmation (brief §9) — never implied by merely viewing or contacting.
const confirmationSchema = new Schema(
  {
    method: { type: String, enum: CONFIRMATION_METHOD_IDS, required: true },
    reference: { type: String, default: '', maxlength: 300 },
    confirmedAt: { type: Date, required: true },
    recordedByAdminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    internalExplanation: { type: String, default: '', maxlength: 1000 },
  },
  { _id: false },
);

const bookingRequestSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    requestNumber: { type: String, required: true, unique: true },
    // Present only for requests created via the Idempotency-Key header —
    // null for anything else, which is why the uniqueness index below is
    // partial rather than a plain unique index on every document.
    idempotencyKey: { type: String, default: null },

    packageId: { type: Schema.Types.ObjectId, ref: 'Package', required: true },
    packageSnapshot: { type: packageSnapshotSchema, required: true },

    startDate: { type: String, required: true }, // 'YYYY-MM-DD' — same string convention as Trip.startDate, deliberately not a Date, to avoid timezone-shift bugs.
    endDate: { type: String, required: true },
    travelerCount: { type: Number, required: true, min: 1, max: 50 },
    flexibleDates: { type: Boolean, default: false },

    customerName: { type: String, required: true, trim: true },
    customerEmail: { type: String, required: true, trim: true, lowercase: true },
    customerPhone: { type: String, default: '', trim: true },
    preferredContactMethod: { type: String, enum: CONTACT_METHOD_IDS, required: true },
    additionalRequirements: { type: String, default: '', maxlength: 1000 },

    status: { type: String, enum: BOOKING_STATUS_IDS, default: 'pending' },
    statusHistory: { type: [statusHistoryEntrySchema], default: [], validate: (v) => v.length <= 50 },
    adminNotes: { type: [adminNoteSchema], default: [], validate: (v) => v.length <= 100 },
    confirmation: { type: confirmationSchema, default: null },
  },
  { timestamps: true },
);

bookingRequestSchema.index({ userId: 1, createdAt: -1 });
bookingRequestSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);
bookingRequestSchema.index({ status: 1, createdAt: -1 });
bookingRequestSchema.index({ packageId: 1 });
bookingRequestSchema.index({ customerEmail: 'text', customerName: 'text', requestNumber: 'text' });

// Mongoose 9: pre hooks no longer take a next() callback — throwing
// synchronously is how a hook now rejects validation.
bookingRequestSchema.pre('validate', function enforceDateOrder() {
  if (this.startDate && this.endDate && this.startDate > this.endDate) {
    throw new Error('startDate cannot be after endDate');
  }
});

export const BookingRequest = mongoose.model('BookingRequest', bookingRequestSchema);
