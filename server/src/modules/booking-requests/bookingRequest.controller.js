import { BookingRequest, CUSTOMER_CANCELLABLE_STATUSES, generateRequestNumber } from './bookingRequest.model.js';
import { Package } from '../packages/package.model.js';
import { IDEMPOTENCY_KEY_PATTERN } from './bookingRequest.validation.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';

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

  ok(res, toCustomerView(doc), 'Inquiry cancelled.');
});
