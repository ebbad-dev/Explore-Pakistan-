import { Membership, getMembershipPlan } from './membership.model.js';
import { ApiError } from '../../middleware/errorHandler.js';

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// The one place that decides "what plan does this account actually have
// right now" — never trusts a cached/local value. A membership with no
// row, or a lapsed one (status no longer 'active', or past its own
// expiresAt), is simply Explorer. This is deliberately synchronous-looking
// from the caller's point of view (one query) so every route that needs
// to enforce a limit can call it without duplicating the lapse logic.
export async function getActiveMembership(userId) {
  const membership = await Membership.findOne({ userId }).lean();
  if (!membership) return null;
  if (membership.status !== 'active') return null;
  if (membership.expiresAt && membership.expiresAt.getTime() < Date.now()) return null;
  return membership;
}

export async function getPlanForUser(userId) {
  const membership = await getActiveMembership(userId);
  return getMembershipPlan(membership ? membership.planId : 'explorer');
}

// Enforced at the one real account-bound store a trip limit can mean
// anything against: Trip documents (server/src/modules/trips/trip.model.js).
// Collections have no server-side persistence at all (see
// docs/PHASE_13_AUDIT.md's explicit note on this) — there is nothing for a
// "collection limit" to be enforced against server-side until that
// changes, so this phase deliberately does not add a fake enforcement
// point for a feature that stays client-local, rather than invent a
// server-side check with nothing real behind it.
export async function assertTripLimit(userId, Trip, additionalCount = 1) {
  const plan = await getPlanForUser(userId);
  if (!Number.isFinite(plan.limits.trips)) return; // unlimited
  const existing = await Trip.countDocuments({ userId });
  if (existing + additionalCount > plan.limits.trips) {
    throw new ApiError(403, `${plan.id === 'explorer' ? 'The free Explorer plan' : 'Your plan'} includes up to ${plan.limits.trips} trip plan${plan.limits.trips === 1 ? '' : 's'}. Delete one or upgrade your membership for unlimited plans.`);
  }
}

// Idempotent: calling this twice for the same Payment (e.g. a duplicated
// webhook delivery, or a webhook arriving after a server-to-server
// verification already activated the same payment) must never stack a
// second year on top, and must never be fooled by two different Payment
// documents that both reference the same providerTransactionId — the
// Payment schema's own unique index on providerTransactionId is the real
// guard against that; this function only ever reads the one Payment it
// was given.
export async function activateMembershipFromPayment(payment) {
  const now = new Date();
  const existing = await Membership.findOne({ userId: payment.userId });

  // Renewing/upgrading extends from "now," never stacks onto a still-
  // active membership's existing expiry — a second annual purchase while
  // time remains on the first is treated as starting a fresh year from
  // today, which is the simplest honest behaviour for a one-time-payment
  // (not subscription) product with no proration logic implemented.
  const startedAt = now;
  const expiresAt = new Date(now.getTime() + YEAR_MS);

  if (existing) {
    existing.planId = payment.planId;
    existing.status = 'active';
    existing.startedAt = startedAt;
    existing.expiresAt = expiresAt;
    existing.lastPaymentId = payment._id;
    await existing.save();
    return existing;
  }

  return Membership.create({
    userId: payment.userId,
    planId: payment.planId,
    status: 'active',
    startedAt,
    expiresAt,
    lastPaymentId: payment._id,
  });
}

// A refund always ends the membership immediately (never a prorated
// partial benefit) — the simplest honest behaviour, and the only one
// implementable without a proration policy this project has never
// defined. Only ever called after the Payment itself has already been
// marked 'refunded'.
export async function cancelMembershipForRefundedPayment(payment) {
  const membership = await Membership.findOne({ userId: payment.userId, lastPaymentId: payment._id });
  if (!membership) return null;
  membership.status = 'cancelled';
  await membership.save();
  return membership;
}
