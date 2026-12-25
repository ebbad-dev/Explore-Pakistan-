import crypto from 'node:crypto';
import { Membership, getMembershipPlan, PAID_MEMBERSHIP_PLAN_IDS } from './membership.model.js';
import { Payment } from './payment.model.js';
import { getActiveMembership, getPlanForUser, activateMembershipFromPayment, cancelMembershipForRefundedPayment } from './membership.service.js';
import { getPaymentProvider, isRealPaymentProviderConfigured } from '../../services/payments/index.js';
import { env } from '../../config/env.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';
import { createNotification } from '../notifications/notification.service.js';
import { AuditLog } from '../admin/auditLog.model.js';
import { User } from '../users/user.model.js';
import { emailService } from '../../services/email/index.js';
import { IDEMPOTENCY_KEY_PATTERN } from './membership.validation.js';
import { escapeRegex } from '../../utils/escapeRegex.js';

function generateOrderRef() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `EP-MEM-${date}-${suffix}`;
}

// Mirrors bookingRequest.controller.js's safeSendEmail exactly: an email
// failure must never roll back or fail the real state change it's
// describing — the membership has already been activated/the payment
// already recorded before this runs.
async function safeSendEmail(sendFn) {
  try {
    await sendFn();
  } catch (err) {
    console.error('[memberships] failed to send email', err);
  }
}

// Writes an audit-log entry attributed to the account the payment
// belongs to, for the webhook path where there is no req.user (no
// authenticated session exists on a server-to-server callback) —
// recordAuditLog(req, ...) itself requires req.user._id, so this calls
// AuditLog.create directly instead, same write-and-move-on philosophy
// (never throws, only logs on failure).
async function recordSystemAuditLog({ actorUserId, action, resourceType, resourceId, summary, metadata = {} }) {
  try {
    await AuditLog.create({ actorUserId, action, resourceType, resourceId, summary, metadata });
  } catch (err) {
    console.error('[memberships] failed to write audit log', err);
  }
}

export const getMyMembership = asyncHandler(async (req, res) => {
  const membership = await getActiveMembership(req.user._id);
  const plan = await getPlanForUser(req.user._id);
  ok(res, {
    plan: { id: plan.id, pricePkr: plan.pricePkr, discountRate: plan.discountRate, limits: plan.limits },
    membership: membership ? {
      status: membership.status,
      startedAt: membership.startedAt,
      expiresAt: membership.expiresAt,
    } : null,
  });
});

export const checkout = asyncHandler(async (req, res) => {
  const rawKey = req.headers['idempotency-key'];
  if (rawKey !== undefined && !IDEMPOTENCY_KEY_PATTERN.test(String(rawKey))) {
    throw new ApiError(400, 'Idempotency-Key header must be 1-100 letters, digits, hyphens or underscores.');
  }
  const idempotencyKey = rawKey ? String(rawKey) : null;

  if (idempotencyKey) {
    const existing = await Payment.findOne({ userId: req.user._id, idempotencyKey });
    if (existing) {
      ok(res, { paymentId: existing._id, checkoutUrl: existing.checkoutUrl, status: existing.status }, 'Checkout already started.', 200);
      return;
    }
  }

  // Outside production, the mock provider is a legitimate stand-in (dev/
  // test only). In production with no real provider configured, checkout
  // must refuse honestly rather than silently falling through to the
  // mock provider and pretending a real gateway is live.
  if (env.isProduction && !isRealPaymentProviderConfigured()) {
    throw new ApiError(503, 'Online payment is not available yet. No real payment provider is configured, so no charge can be made.');
  }

  const { planId } = req.body;
  const plan = getMembershipPlan(planId);
  if (!PAID_MEMBERSHIP_PLAN_IDS.includes(plan.id)) throw new ApiError(400, 'Explorer is free and has no checkout.');

  const provider = getPaymentProvider();
  const orderRef = generateOrderRef();

  const payment = await Payment.create({
    userId: req.user._id,
    planId: plan.id,
    provider: provider.name,
    amount: plan.pricePkr,
    currency: 'PKR',
    status: 'pending',
    orderRef,
    idempotencyKey,
  });

  let session;
  try {
    session = await provider.createCheckoutSession({
      orderRef,
      amount: plan.pricePkr,
      currency: 'PKR',
      planName: plan.id,
      customerName: req.user.name,
      customerEmail: req.user.email,
      returnUrl: `${env.appPublicUrl}/membership?checkout=return&paymentId=${payment._id}`,
      cancelUrl: `${env.appPublicUrl}/membership?checkout=return&paymentId=${payment._id}&cancelled=1`,
    });
  } catch (err) {
    payment.status = 'failed';
    payment.failureReason = err.message;
    await payment.save();
    throw new ApiError(502, `Could not start checkout with the payment provider: ${err.message}`);
  }

  payment.checkoutUrl = session.checkoutUrl;
  payment.providerOrderId = session.providerOrderId || null;
  await payment.save();

  await recordAuditLog(req, {
    action: 'membership.checkout_started',
    resourceType: 'Payment',
    resourceId: payment._id,
    summary: `Started checkout for ${plan.id} membership via ${provider.name}.`,
  });

  ok(res, {
    paymentId: payment._id,
    checkoutUrl: session.checkoutUrl,
    method: session.method,
    formFields: session.formFields || null,
  }, 'Checkout started.', 201);
});

export const getMyPayment = asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({ _id: req.params.id, userId: req.user._id }).lean();
  if (!payment) throw new ApiError(404, 'Payment not found.');
  ok(res, {
    _id: payment._id, planId: payment.planId, provider: payment.provider, amount: payment.amount,
    currency: payment.currency, status: payment.status, orderRef: payment.orderRef,
    createdAt: payment.createdAt,
  });
});

// Explicit server-to-server verification path (brief §4's "documented
// provider-status verification" option) — lets the return page actively
// ask "is this actually done yet?" instead of only waiting passively for
// a webhook that may never arrive (e.g. a provider whose adapter hasn't
// implemented webhook signature verification yet — see
// payfastProvider.js). Idempotent for the same reason processWebhookEvent
// below is: calling it twice on an already-completed payment is a no-op.
export const verifyMyPayment = asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({ _id: req.params.id, userId: req.user._id });
  if (!payment) throw new ApiError(404, 'Payment not found.');
  if (payment.status !== 'pending') {
    ok(res, { status: payment.status });
    return;
  }

  const provider = getPaymentProvider();
  if (provider.name !== payment.provider) throw new ApiError(409, 'Payment provider no longer matches this order.');
  const result = await provider.verifyPayment({ providerOrderId: payment.providerOrderId, providerTransactionId: payment.providerTransactionId, orderRef: payment.orderRef, amount: payment.amount, currency: payment.currency });
  payment.events.push({ source: 'server_verify', payload: result.raw || {} });

  if (result.status === 'completed') {
    await finalizePaymentCompleted(payment, result.providerTransactionId);
  } else if (result.status === 'failed') {
    payment.status = 'failed';
    payment.failureReason = 'Payment provider reported this transaction as failed.';
    await payment.save();
  } else {
    await payment.save();
  }

  ok(res, { status: payment.status });
});

// The one function that is ever allowed to mark a Payment 'completed' and
// activate the membership it's for — called from both the webhook path
// and the explicit verify path above, so there is exactly one activation
// code path regardless of which one actually observes success first.
// Idempotent: a Payment already 'completed' is left untouched (its
// providerTransactionId's unique index is the hard backstop against two
// different Payment documents ever claiming the same real transaction).
async function finalizePaymentCompleted(payment, providerTransactionId) {
  if (payment.status === 'completed') return;
  payment.status = 'completed';
  if (providerTransactionId) payment.providerTransactionId = providerTransactionId;
  await payment.save();

  const membership = await activateMembershipFromPayment(payment);

  await recordSystemAuditLog({
    actorUserId: payment.userId,
    action: 'membership.activated',
    resourceType: 'Membership',
    resourceId: membership._id,
    summary: `Activated ${payment.planId} membership from payment ${payment.orderRef}.`,
  });
  await createNotification({
    userId: payment.userId,
    type: 'membership.activated',
    title: 'Membership activated',
    message: `Your ${payment.planId} membership is now active until ${membership.expiresAt.toISOString().slice(0, 10)}.`,
    resourceType: 'Membership',
    resourceId: membership._id,
  });

  const user = await User.findById(payment.userId).lean();
  if (user) {
    await safeSendEmail(() => emailService.sendMembershipActivatedEmail({
      to: user.email,
      name: user.name,
      planId: payment.planId,
      expiresAt: membership.expiresAt,
      membershipUrl: `${env.appPublicUrl}/membership`,
    }));
  }
}

// One webhook route per provider (see membership.routes.js) —
// req.params.provider picks which adapter's parseWebhookEvent runs, so a
// provider's own webhook payload shape never has to be sniffed.
export const handleWebhook = asyncHandler(async (req, res) => {
  const provider = getPaymentProvider();
  if (provider.name !== req.params.provider) {
    // The configured provider doesn't match the URL a webhook arrived on
    // — most likely a stale/misconfigured endpoint on the provider's
    // side after a provider switch. Acknowledge with 200 so the provider
    // doesn't retry forever, but do nothing with it.
    res.status(200).json({ received: true, ignored: true });
    return;
  }

  let event;
  try {
    event = provider.parseWebhookEvent(req);
  } catch (err) {
    console.error('[memberships] webhook rejected:', err.message);
    res.status(400).json({ received: false, error: 'Signature verification failed.' });
    return;
  }

  if (event.ignored || (!event.providerOrderId && !event.providerTransactionId)) {
    res.status(200).json({ received: true, ignored: true });
    return;
  }
  const payment = await Payment.findOne({
    provider: provider.name,
    $or: [
      { providerOrderId: event.providerOrderId },
      ...(event.providerTransactionId ? [{ providerTransactionId: event.providerTransactionId }] : []),
    ],
  });
  if (!payment) {
    // Acknowledge rather than error — a webhook for an order this system
    // never created (e.g. a test event from the provider's dashboard)
    // isn't actionable, but retrying it forever helps no one either.
    res.status(200).json({ received: true, matched: false });
    return;
  }

  payment.events.push({ source: 'webhook', payload: event.raw || {} });
  if (provider.name === 'safepay' && payment.status === 'pending') {
    const result = await provider.verifyPayment({ providerOrderId: payment.providerOrderId, orderRef: payment.orderRef, amount: payment.amount, currency: payment.currency });
    payment.events.push({ source: 'server_verify', payload: result.raw || {} });
    event = result;
  }

  if (event.status === 'completed') {
    await finalizePaymentCompleted(payment, event.providerTransactionId);
  } else if (event.status === 'failed' && payment.status === 'pending') {
    payment.status = 'failed';
    payment.failureReason = 'Payment provider reported this transaction as failed.';
    await payment.save();
  } else {
    await payment.save();
  }

  res.status(200).json({ received: true, matched: true });
});

/* ---------------- Admin ---------------- */

export const listAdminMemberships = asyncHandler(async (req, res) => {
  const { page, limit, status, planId } = req.query;
  const filter = {};
  if (status) filter.status = status;
  if (planId) filter.planId = planId;

  const [items, total] = await Promise.all([
    Membership.find(filter).populate('userId', 'name email').sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Membership.countDocuments(filter),
  ]);
  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const listAdminPayments = asyncHandler(async (req, res) => {
  const { page, limit, status, provider, q } = req.query;
  const filter = {};
  if (status) filter.status = status;
  if (provider) filter.provider = provider;
  if (q) filter.orderRef = { $regex: escapeRegex(q.trim()), $options: 'i' };

  const [items, total] = await Promise.all([
    Payment.find(filter).populate('userId', 'name email').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Payment.countDocuments(filter),
  ]);
  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const getAdminPayment = asyncHandler(async (req, res) => {
  const payment = await Payment.findById(req.params.id).populate('userId', 'name email').lean();
  if (!payment) throw new ApiError(404, 'Payment not found.');
  ok(res, payment);
});

// Records that a refund happened — it does NOT itself call the payment
// provider's refund API (no such integration is built in this phase; see
// docs/PHASE_13_AUDIT.md). An admin uses this after actually issuing the
// refund through the provider's own dashboard or support channel, so this
// system's records match reality. Always ends the membership immediately
// (see membership.service.js's cancelMembershipForRefundedPayment).
export const recordPaymentRefund = asyncHandler(async (req, res) => {
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw new ApiError(404, 'Payment not found.');
  if (payment.status !== 'completed') throw new ApiError(409, 'Only a completed payment can be recorded as refunded.');

  const { amount, note } = req.body;
  payment.status = 'refunded';
  payment.refundedAmount = amount ?? payment.amount;
  payment.refundedAt = new Date();
  payment.refundNote = note;
  await payment.save();

  const membership = await cancelMembershipForRefundedPayment(payment);

  await recordAuditLog(req, {
    action: 'membership.refund_recorded',
    resourceType: 'Payment',
    resourceId: payment._id,
    summary: `Recorded a refund of ${payment.refundedAmount} for payment ${payment.orderRef}.`,
    metadata: { note },
  });
  if (membership) {
    await createNotification({
      userId: payment.userId,
      type: 'membership.refunded',
      title: 'Membership refunded',
      message: 'Your membership payment was refunded and your plan has reverted to Explorer.',
      resourceType: 'Membership',
      resourceId: membership._id,
    });
    const user = await User.findById(payment.userId).lean();
    if (user) {
      await safeSendEmail(() => emailService.sendMembershipRefundedEmail({ to: user.email, name: user.name, planId: payment.planId }));
    }
  }

  ok(res, payment.toObject(), 'Refund recorded.');
});
