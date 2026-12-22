import mongoose from 'mongoose';

const { Schema } = mongoose;

// A Payment is created the instant a checkout session is requested
// (status 'pending') and is the complete, append-only record of what was
// asked for and what the provider actually reported — nothing here is
// ever deleted, and 'completed' is set only after the provider's own
// status has been verified server-to-server (never from a client-supplied
// "it worked" flag, and never guessed from a redirect alone).
export const PAYMENT_STATUS_IDS = ['pending', 'completed', 'failed', 'cancelled', 'refunded'];
export const PAYMENT_PROVIDER_IDS = ['payfast', 'safepay', 'mock'];

// A provider's own raw webhook/callback payload, kept verbatim for audit
// and dispute resolution — never trusted as the source of truth for
// `status` by itself (see membership.service.js's activateMembership),
// but always recorded so a real discrepancy is investigable later.
const providerEventSchema = new Schema(
  {
    source: { type: String, enum: ['webhook', 'server_verify', 'manual'], required: true },
    receivedAt: { type: Date, default: Date.now },
    payload: { type: Schema.Types.Mixed, default: {} },
  },
  { _id: false },
);

const paymentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    planId: { type: String, required: true },
    provider: { type: String, enum: PAYMENT_PROVIDER_IDS, required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'PKR' },
    status: { type: String, enum: PAYMENT_STATUS_IDS, default: 'pending' },

    // Our own order reference, generated server-side, sent to the
    // provider as the merchant order id and used to correlate its
    // webhook/callback back to this exact Payment — never a Mongo
    // ObjectId directly, so it reads sensibly in a provider's own
    // dashboard and never leaks internal id structure.
    orderRef: { type: String, required: true, unique: true },

    // Replaying the same Idempotency-Key header for the same user+plan
    // returns the original pending/active checkout rather than opening a
    // second one — mirrors BookingRequest/SupplierEnquiry's own
    // idempotencyKey pattern exactly.
    idempotencyKey: { type: String, default: null },

    // The provider's own identifiers, once it assigns them — partial/
    // unique so two different payments can never be credited by the same
    // provider transaction (duplicate-webhook / replay protection).
    providerOrderId: { type: String, default: null },
    providerTransactionId: { type: String, default: null },

    checkoutUrl: { type: String, default: null },
    failureReason: { type: String, default: null },

    refundedAmount: { type: Number, default: 0, min: 0 },
    refundedAt: { type: Date, default: null },
    refundNote: { type: String, default: '', maxlength: 500 },

    events: { type: [providerEventSchema], default: [] },
  },
  { timestamps: true },
);

paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ providerTransactionId: 1 }, { unique: true, partialFilterExpression: { providerTransactionId: { $type: 'string' } } });
paymentSchema.index({ providerOrderId: 1 }, { unique: true, partialFilterExpression: { providerOrderId: { $type: 'string' } } });
paymentSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const Payment = mongoose.model('Payment', paymentSchema);
