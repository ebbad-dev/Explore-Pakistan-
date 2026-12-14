import mongoose from 'mongoose';

const { Schema } = mongoose;

// The one canonical list of plans, kept server-side so entitlement
// enforcement never trusts a client-supplied limit or discount rate.
// Deliberately mirrors src/data/membership.js's content exactly (same
// pattern as package.model.js's own MEMBERSHIP_PLAN_IDS mirror) — if one
// changes, the other must be updated to match; there is no shared import
// across the two Node workspaces.
export const MEMBERSHIP_PLANS = {
  explorer: { id: 'explorer', pricePkr: 0, discountRate: 0, limits: { trips: 3, collections: 2 } },
  plus: { id: 'plus', pricePkr: 1499, discountRate: 0.05, limits: { trips: Infinity, collections: Infinity } },
  trailblazer: { id: 'trailblazer', pricePkr: 3999, discountRate: 0.1, limits: { trips: Infinity, collections: Infinity } },
};
export const MEMBERSHIP_PLAN_IDS = Object.keys(MEMBERSHIP_PLANS);
// Explorer is free — there is nothing to buy, so it's never a valid
// checkout target.
export const PAID_MEMBERSHIP_PLAN_IDS = MEMBERSHIP_PLAN_IDS.filter((id) => MEMBERSHIP_PLANS[id].pricePkr > 0);

export function getMembershipPlan(id) {
  return MEMBERSHIP_PLANS[id] || MEMBERSHIP_PLANS.explorer;
}

export const MEMBERSHIP_STATUS_IDS = ['active', 'expired', 'cancelled'];

// One document per user — the account's *current* entitlement, derived
// from its most recent completed, unrefunded Payment. Payment is the
// append-only history; this is the fast-lookup projection of "what plan
// does this account actually have right now." A user with no document at
// all, or whose document has lapsed (status 'expired'/'cancelled', or
// expiresAt in the past), is simply on the free Explorer plan — there is
// no Membership row for Explorer itself.
const membershipSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    planId: { type: String, enum: PAID_MEMBERSHIP_PLAN_IDS, required: true },
    status: { type: String, enum: MEMBERSHIP_STATUS_IDS, default: 'active' },
    startedAt: { type: Date, required: true },
    // Annual, one-time payment only (brief §"start with annual one-time
    // payments; do not enable automatic renewal without explicit customer
    // consent") — expiresAt is simply startedAt + 1 year, and there is no
    // autoRenew flag anywhere in this schema because nothing in this
    // system ever renews a membership without the customer initiating and
    // paying for a brand-new checkout.
    expiresAt: { type: Date, required: true },
    // The Payment that most recently activated or renewed this
    // membership — lets the admin view jump straight from an entitlement
    // to the real payment that authorized it.
    lastPaymentId: { type: Schema.Types.ObjectId, ref: 'Payment', default: null },
  },
  { timestamps: true },
);

membershipSchema.index({ status: 1, expiresAt: 1 });

export const Membership = mongoose.model('Membership', membershipSchema);
