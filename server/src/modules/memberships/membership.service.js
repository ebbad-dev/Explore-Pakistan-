import { Membership, getMembershipPlan } from './membership.model.js';
import { ApiError } from '../../middleware/errorHandler.js';

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// The one place that decides "what plan does this account actually have right now" — never trusts a cached/local value.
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

// Enforced at the one real account-bound store a trip limit can mean anything against: Trip documents.
export async function assertTripLimit(userId, Trip, additionalCount = 1) {
  const plan = await getPlanForUser(userId);
  if (!Number.isFinite(plan.limits.trips)) return; // unlimited
  const existing = await Trip.countDocuments({ userId });
  if (existing + additionalCount > plan.limits.trips) {
    throw new ApiError(403, `${plan.id === 'explorer' ? 'The free Explorer plan' : 'Your plan'} includes up to ${plan.limits.trips} trip plan${plan.limits.trips === 1 ? '' : 's'}. Delete one or upgrade your membership for unlimited plans.`);
  }
}

// Idempotent: calling this twice for the same Payment must never stack a second year on top
export async function activateMembershipFromPayment(payment) {
  const now = new Date();
  const existing = await Membership.findOne({ userId: payment.userId });

  // Renewing/upgrading extends from "now," never stacks onto a still- active membership's existing expiry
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

// A refund always ends the membership immediately — the simplest honest behaviour
export async function cancelMembershipForRefundedPayment(payment) {
  const membership = await Membership.findOne({ userId: payment.userId, lastPaymentId: payment._id });
  if (!membership) return null;
  membership.status = 'cancelled';
  await membership.save();
  return membership;
}
