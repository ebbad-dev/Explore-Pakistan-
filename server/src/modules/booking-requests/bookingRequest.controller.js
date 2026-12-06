import { BookingRequest, CUSTOMER_CANCELLABLE_STATUSES, BOOKING_STATUS_TRANSITIONS, generateRequestNumber } from './bookingRequest.model.js';
import { Package } from '../packages/package.model.js';
import { IDEMPOTENCY_KEY_PATTERN } from './bookingRequest.validation.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';
import { createNotification } from '../notifications/notification.service.js';
import { emailService } from '../../services/email/index.js';
import { env } from '../../config/env.js';

// Email-provider failure must never roll back or fail the real request
// it's describing (brief §17) — the request/status change has already
// been saved before this runs. Mirrors recordAuditLog/createNotification's
// write-and-move-on philosophy: catch, log, move on.
async function safeSendEmail(sendFn) {
  try {
    await sendFn();
  } catch (err) {
    console.error('[booking] failed to send email', err);
  }
}

// Maps a new booking status to the notification it generates — kept in
// one place so every status-driven notification (customer cancellation
// included) has a consistent type/title. The message is always the real,
// specific text already written for that event (the customer-visible
// statusHistory message for admin-driven changes; a fixed, accurate
// sentence for the two customer-driven events), never a generic one.
const STATUS_NOTIFICATION_TYPES = {
  under_review: 'booking.under_review',
  operator_contacted: 'booking.operator_contacted',
  awaiting_customer: 'booking.awaiting_customer',
  confirmed: 'booking.confirmed',
  declined: 'booking.declined',
  cancelled: 'booking.cancelled',
};
const STATUS_NOTIFICATION_TITLES = {
  under_review: 'Inquiry under review',
  operator_contacted: 'Operator contacted',
  awaiting_customer: 'Your response is needed',
  confirmed: 'Inquiry confirmed',
  declined: 'Inquiry declined',
  cancelled: 'Inquiry cancelled',
};

// Never includes adminNotes — the private/customer-visible split is
// enforced here, once, rather than trusting every call site to remember
// to strip it. Used by every customer-facing response in this file.
function toCustomerView(doc) {
  const obj = doc.toObject();
  delete obj.adminNotes;
  return obj;
}

function buildPackageSnapshot(pkg) {
  return {
    slug: pkg.slug,
    title: pkg.title,
    operatorName: pkg.operator.name,
    operatorSourceUrl: pkg.operator.sourceUrl,
    destinationSlugs: pkg.destinationSlugs,
    durationLabel: pkg.durationLabel,
    priceAmount: pkg.priceAmount,
    currency: pkg.currency,
    priceBasis: pkg.priceBasis,
    priceQualifier: pkg.priceQualifier,
    priceVerifiedAt: pkg.priceVerifiedAt,
  };
}

export const createBookingRequest = asyncHandler(async (req, res) => {
  const rawKey = req.headers['idempotency-key'];
  if (rawKey !== undefined && !IDEMPOTENCY_KEY_PATTERN.test(String(rawKey))) {
    throw new ApiError(400, 'Idempotency-Key header must be 1-100 letters, digits, hyphens or underscores.');
  }
  const idempotencyKey = rawKey ? String(rawKey) : null;

  // Replaying the same key for the same user returns the original request
  // untouched — no second request, no second round of notifications/
  // emails once those are wired up (brief §6).
  if (idempotencyKey) {
    const existing = await BookingRequest.findOne({ userId: req.user._id, idempotencyKey }).select('-adminNotes');
    if (existing) {
      ok(res, toCustomerView(existing), 'Inquiry already received.', 200);
      return;
    }
  }

  const body = req.body;

  // The backend resolves and snapshots the package itself — nothing about
  // price, operator, or publication status is ever accepted from the
  // client (brief §5). A package that isn't published, or that the
  // operator has marked unavailable, cannot be inquired about.
  const pkg = await Package.findOne({ slug: body.packageSlug, isPublished: true });
  if (!pkg) throw new ApiError(404, `No package found for "${body.packageSlug}".`);
  if (pkg.availabilityStatus === 'unavailable') {
    throw new ApiError(400, 'This package is not currently available for inquiries.');
  }

  let doc;
  // generateRequestNumber() is collision-resistant, not collision-proof —
  // retry a handful of times on the astronomically unlikely unique-index
  // violation rather than ever surfacing it to the customer as a 500.
  for (let attempt = 0; attempt < 5 && !doc; attempt += 1) {
    try {
      doc = await BookingRequest.create({
        userId: req.user._id,
        requestNumber: generateRequestNumber(),
        idempotencyKey,
        packageId: pkg._id,
        packageSnapshot: buildPackageSnapshot(pkg),
        startDate: body.startDate,
        endDate: body.endDate,
        travelerCount: body.travelerCount,
        flexibleDates: body.flexibleDates,
        customerName: req.user.name,
        customerEmail: req.user.email,
        customerPhone: body.customerPhone,
        preferredContactMethod: body.preferredContactMethod,
        additionalRequirements: body.additionalRequirements,
        statusHistory: [{
          fromStatus: null, toStatus: 'pending', message: 'Inquiry received.',
          actorRole: 'customer', actorUserId: req.user._id,
        }],
      });
    } catch (err) {
      const isRequestNumberCollision = err.code === 11000 && err.keyPattern?.requestNumber;
      if (!isRequestNumberCollision) throw err;
    }
  }
  if (!doc) throw new ApiError(500, 'Could not generate a unique request reference. Please try again.');

  await recordAuditLog(req, {
    action: 'booking.create',
    resourceType: 'BookingRequest',
    resourceId: doc._id,
    summary: `Created booking inquiry ${doc.requestNumber} for "${pkg.title}".`,
  });

  // Only reached on an actual new document — the idempotent-replay branch
  // above returns before this, so a retried submission never creates a
  // second notification (brief §6/§16).
  await createNotification({
    userId: req.user._id,
    type: 'booking.received',
    title: 'Inquiry received',
    message: `We've received your inquiry for "${pkg.title}" (reference ${doc.requestNumber}). This is not a confirmed reservation.`,
    resourceType: 'BookingRequest',
    resourceId: doc._id,
  });

  await safeSendEmail(() => emailService.sendBookingConfirmationEmail({
    to: req.user.email, name: req.user.name, packageTitle: pkg.title,
    bookingId: doc.requestNumber, statusUrl: `${env.appPublicUrl}/account`,
  }));

  ok(res, toCustomerView(doc), 'Inquiry received.', 201);
});

export const listMyBookingRequests = asyncHandler(async (req, res) => {
  const { page, limit } = req.query;
  const filter = { userId: req.user._id };

  const [items, total] = await Promise.all([
    BookingRequest.find(filter).select('-adminNotes').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    BookingRequest.countDocuments(filter),
  ]);

  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const getMyBookingRequest = asyncHandler(async (req, res) => {
  const doc = await BookingRequest.findOne({ _id: req.params.id, userId: req.user._id }).select('-adminNotes');
  // Identical 404 whether the id doesn't exist or belongs to someone else —
  // same cross-user-isolation pattern as Trip/Favorite (never a 403, which
  // would confirm the id is valid and just not theirs).
  if (!doc) throw new ApiError(404, 'Booking request not found.');
  ok(res, doc.toObject());
});

export const cancelMyBookingRequest = asyncHandler(async (req, res) => {
  const doc = await BookingRequest.findOne({ _id: req.params.id, userId: req.user._id });
  if (!doc) throw new ApiError(404, 'Booking request not found.');

  if (!CUSTOMER_CANCELLABLE_STATUSES.includes(doc.status)) {
    throw new ApiError(409, `A request in status "${doc.status}" cannot be cancelled here.`);
  }

  const fromStatus = doc.status;
  doc.status = 'cancelled';
  doc.statusHistory.push({
    fromStatus, toStatus: 'cancelled',
    message: req.body.reason || 'Cancelled by customer.',
    actorRole: 'customer', actorUserId: req.user._id,
  });
  await doc.save();

  await recordAuditLog(req, {
    action: 'booking.cancel',
    resourceType: 'BookingRequest',
    resourceId: doc._id,
    summary: `Customer cancelled booking inquiry ${doc.requestNumber}.`,
  });

  await createNotification({
    userId: req.user._id,
    type: 'booking.cancelled',
    title: STATUS_NOTIFICATION_TITLES.cancelled,
    message: `Your inquiry for "${doc.packageSnapshot.title}" (reference ${doc.requestNumber}) has been cancelled.`,
    resourceType: 'BookingRequest',
    resourceId: doc._id,
  });

  await safeSendEmail(() => emailService.sendBookingStatusEmail({
    to: doc.customerEmail, name: doc.customerName, packageTitle: doc.packageSnapshot.title,
    bookingId: doc.requestNumber, status: 'cancelled', statusUrl: `${env.appPublicUrl}/account`,
  }));

  ok(res, toCustomerView(doc), 'Inquiry cancelled.');
});

// --- Admin (authenticate + authorize('admin'), applied by the router) ---

export const listAdminBookingRequests = asyncHandler(async (req, res) => {
  const { q, status, packageSlug, dateFrom, dateTo, sort, page, limit } = req.query;
  const filter = {};
  if (status) filter.status = status;
  if (packageSlug) filter['packageSnapshot.slug'] = packageSlug;
  if (dateFrom || dateTo) {
    filter.startDate = {};
    if (dateFrom) filter.startDate.$gte = dateFrom;
    if (dateTo) filter.startDate.$lte = dateTo;
  }
  if (q) {
    filter.$or = [
      { requestNumber: { $regex: q, $options: 'i' } },
      { customerName: { $regex: q, $options: 'i' } },
      { customerEmail: { $regex: q, $options: 'i' } },
    ];
  }

  const sortSpec = sort === 'oldest' ? { createdAt: 1 } : sort === 'startDate' ? { startDate: 1 } : { createdAt: -1 };

  const [items, total] = await Promise.all([
    BookingRequest.find(filter).sort(sortSpec).skip((page - 1) * limit).limit(limit).lean(),
    BookingRequest.countDocuments(filter),
  ]);

  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const getAdminBookingRequest = asyncHandler(async (req, res) => {
  const doc = await BookingRequest.findById(req.params.id).lean();
  if (!doc) throw new ApiError(404, 'Booking request not found.');
  ok(res, doc);
});

// The only way any request ever reaches 'confirmed' — genuine operator
// confirmation details are required in the same request body, never
// implied by merely viewing the request or a prior status change (brief
// §9). Every transition is checked against the explicit, server-side-only
// matrix; the frontend/admin UI never gets to assign an arbitrary status.
export const updateBookingRequestStatus = asyncHandler(async (req, res) => {
  const doc = await BookingRequest.findById(req.params.id);
  if (!doc) throw new ApiError(404, 'Booking request not found.');

  const { status: toStatus, message, confirmation, operatorCancellationConfirmed } = req.body;
  const fromStatus = doc.status;

  const allowedNextStatuses = BOOKING_STATUS_TRANSITIONS[fromStatus] || [];
  if (!allowedNextStatuses.includes(toStatus)) {
    throw new ApiError(409, `Cannot move a request from "${fromStatus}" to "${toStatus}".`);
  }

  if (toStatus === 'confirmed') {
    if (!confirmation) {
      throw new ApiError(400, 'Recording genuine operator confirmation details is required to mark a request confirmed.');
    }
    doc.confirmation = { ...confirmation, recordedByAdminId: req.user._id };
  }

  if (fromStatus === 'confirmed' && toStatus === 'cancelled' && !operatorCancellationConfirmed) {
    throw new ApiError(400, 'Cancelling a confirmed request requires explicit acknowledgement that the operator cancellation was confirmed.');
  }

  doc.status = toStatus;
  doc.statusHistory.push({
    fromStatus, toStatus, message, actorRole: 'admin', actorUserId: req.user._id,
  });
  await doc.save();

  const action = toStatus === 'confirmed' ? 'booking.confirm'
    : toStatus === 'declined' ? 'booking.decline'
      : toStatus === 'cancelled' ? 'booking.admin-cancel'
        : 'booking.status-change';
  await recordAuditLog(req, {
    action,
    resourceType: 'BookingRequest',
    resourceId: doc._id,
    summary: `${doc.requestNumber}: ${fromStatus} → ${toStatus}.`,
    metadata: { fromStatus, toStatus },
  });

  await createNotification({
    userId: doc.userId,
    type: STATUS_NOTIFICATION_TYPES[toStatus],
    title: STATUS_NOTIFICATION_TITLES[toStatus],
    message,
    resourceType: 'BookingRequest',
    resourceId: doc._id,
  });

  await safeSendEmail(() => emailService.sendBookingStatusEmail({
    to: doc.customerEmail, name: doc.customerName, packageTitle: doc.packageSnapshot.title,
    bookingId: doc.requestNumber, status: toStatus, statusUrl: `${env.appPublicUrl}/account`,
  }));

  ok(res, doc.toObject(), 'Status updated.');
});

// Private — this is the admin detail view, so adminNotes stays in the
// response; nothing about this endpoint is ever reachable from a
// customer-facing route.
export const addBookingRequestNote = asyncHandler(async (req, res) => {
  const doc = await BookingRequest.findById(req.params.id);
  if (!doc) throw new ApiError(404, 'Booking request not found.');

  doc.adminNotes.push({ adminUserId: req.user._id, note: req.body.note });
  await doc.save();

  await recordAuditLog(req, {
    action: 'booking.note-added',
    resourceType: 'BookingRequest',
    resourceId: doc._id,
    summary: `Added an internal note to ${doc.requestNumber}.`,
  });

  ok(res, doc.toObject(), 'Note added.', 201);
});
