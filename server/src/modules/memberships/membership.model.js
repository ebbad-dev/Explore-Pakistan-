import mongoose from 'mongoose';

const { Schema } = mongoose;

// The one canonical list of plans, kept server-side so entitlement enforcement never trusts a client-supplied limit or
export const MEMBERSHIP_PLANS = {
  explorer: { id: 'explorer', pricePkr: 0, discountRate: 0, limits: { trips: 3, collections: 2 } },
  plus: { id: 'plus', pricePkr: 1499, discountRate: 0.05, limits: { trips: Infinity, collections: Infinity } },
  trailblazer: { id: 'trailblazer', pricePkr: 3999, discountRate: 0.1, limits: { trips: Infinity, collections: Infinity } },
};
export const MEMBERSHIP_PLAN_IDS = Object.keys(MEMBERSHIP_PLANS);
// Explorer is free — there is nothing to buy, so it's never a valid checkout target.
export const PAID_MEMBERSHIP_PLAN_IDS = MEMBERSHIP_PLAN_IDS.filter((id) => MEMBERSHIP_PLANS[id].pricePkr > 0);

export function getMembershipPlan(id) {
  return MEMBERSHIP_PLANS[id] || MEMBERSHIP_PLANS.explorer;
}

export const MEMBERSHIP_STATUS_IDS = ['active', 'expired', 'cancelled'];

// One document per user — the account's *current* entitlement, derived from its most recent completed, unrefunded Payment.
const membershipSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    planId: { type: String, enum: PAID_MEMBERSHIP_PLAN_IDS, required: true },
    status: { type: String, enum: MEMBERSHIP_STATUS_IDS, default: 'active' },
    startedAt: { type: Date, required: true },
    // Annual, one-time payment only — expiresAt is simply startedAt + 1 year
    expiresAt: { type: Date, required: true },
    // The Payment that most recently activated or renewed this membership
    lastPaymentId: { type: Schema.Types.ObjectId, ref: 'Payment', default: null },
  },
  { timestamps: true },
);

membershipSchema.index({ status: 1, expiresAt: 1 });

export const Membership = mongoose.model('Membership', membershipSchema);
