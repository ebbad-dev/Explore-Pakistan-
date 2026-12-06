import { Review } from './review.model.js';
import { Destination } from '../destinations/destination.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';
import { createNotification } from '../notifications/notification.service.js';

function sortSpecFor(sort) {
  if (sort === 'highest') return { rating: -1, createdAt: -1 };
  if (sort === 'lowest') return { rating: 1, createdAt: -1 };
  return { createdAt: -1 };
}

// Only the fields a customer-authored, moderation-private record is
// actually safe to return to its own author: never the moderator's
// identity, only the rejection reason text (brief §4C's settled product
// decision), and never to anyone but the author (callers always scope the
// lookup by userId first).
function toAccountView(review) {
  return {
    id: review._id,
    destinationId: review.destinationId,
    rating: review.rating,
    title: review.title,
    body: review.body,
    status: review.status,
    rejectionReason: review.status === 'rejected' ? (review.moderation?.reason || '') : null,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

// Public — no authentication. Returns only `published` reviews for a
// currently published destination; pending/rejected reviews, and reviews on
// an unpublished destination, are never reachable through this endpoint.
export const listDestinationReviews = asyncHandler(async (req, res) => {
  const { page, limit, sort } = req.query;
  const destination = await Destination.findOne({ slug: req.params.slug, isPublished: true }).lean();
  if (!destination) throw new ApiError(404, `No destination found for "${req.params.slug}"`);

  const filter = { destinationId: destination._id, status: 'published' };

  // The aggregate summary must reflect every published review for this
  // destination, not just the current page (brief §7) — computed from the
  // same filter, independent of page/limit.
  const distributionAgg = await Review.aggregate([
    { $match: filter },
    { $group: { _id: '$rating', count: { $sum: 1 } } },
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let totalItems = 0;
  let ratingSum = 0;
  for (const bucket of distributionAgg) {
    distribution[bucket._id] = bucket.count;
    totalItems += bucket.count;
    ratingSum += bucket._id * bucket.count;
  }
  const average = totalItems > 0 ? Math.round((ratingSum / totalItems) * 100) / 100 : null;

  const reviews = await Review.find(filter)
    .sort(sortSpecFor(sort))
    .skip((page - 1) * limit)
    .limit(limit)
    .populate({ path: 'userId', select: 'name' })
    .lean();

  // Only explicitly selected public fields ever leave this handler — never
  // the author's email, never a populated User document, never moderation
  // metadata. No `isOwner`: see review.routes.js for why.
  const items = reviews.map((r) => ({
    id: r._id,
    authorName: r.userId?.name || 'A traveler',
    rating: r.rating,
    title: r.title,
    body: r.body,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));

  ok(res, {
    items,
    pagination: { page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)) },
    summary: { average, count: totalItems, distribution },
  });
});

// Authenticated. The backend resolves the destination itself — nothing
// about destination identity, ownership, status, or moderation is ever
// accepted from the client.
export const submitReview = asyncHandler(async (req, res) => {
  const { destinationSlug, rating, title, body } = req.body;

  const destination = await Destination.findOne({ slug: destinationSlug, isPublished: true });
  if (!destination) throw new ApiError(404, `No destination found for "${destinationSlug}"`);

  let review;
  try {
    review = await Review.create({
      userId: req.user._id,
      destinationId: destination._id,
      rating,
      title,
      body,
    });
  } catch (err) {
    // The real duplicate-prevention mechanism is the unique index on
    // {userId, destinationId} — this catch is the final, concurrency-safe
    // handling of it, not the only check.
    if (err?.code === 11000) {
      throw new ApiError(409, 'You have already reviewed this destination.');
    }
    throw err;
  }

  ok(res, toAccountView(review), 'Review submitted and is awaiting moderation.', 201);
});

// Authenticated, private to the caller — includes all three statuses and
// the rejection reason (never any other author's).
export const listMyReviews = asyncHandler(async (req, res) => {
  const { page, limit } = req.query;
  const filter = { userId: req.user._id };

  const [reviews, totalItems] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: 'destinationId', select: 'name slug' })
      .lean(),
    Review.countDocuments(filter),
  ]);

  const items = reviews.map((r) => ({
    id: r._id,
    destination: r.destinationId ? { name: r.destinationId.name, slug: r.destinationId.slug } : null,
    rating: r.rating,
    title: r.title,
    body: r.body,
    status: r.status,
    rejectionReason: r.status === 'rejected' ? (r.moderation?.reason || '') : null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));

  ok(res, { items, pagination: { page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)) } });
});

// Authenticated, owned-only. Editing always returns the review to `pending`
// and clears any prior moderation metadata — a published or rejected review
// must be re-approved after its content changes (brief §4D, mandatory).
export const updateReview = asyncHandler(async (req, res) => {
  const review = await Review.findOne({ _id: req.params.id, userId: req.user._id });
  // Identical 404 for "doesn't exist" and "belongs to someone else" — same
  // cross-user-isolation pattern as every other owned-resource route here.
  if (!review) throw new ApiError(404, 'Review not found.');

  if (req.body.rating !== undefined) review.rating = req.body.rating;
  if (req.body.title !== undefined) review.title = req.body.title;
  if (req.body.body !== undefined) review.body = req.body.body;

  review.status = 'pending';
  review.moderation = null;
  await review.save();

  ok(res, toAccountView(review), 'Review updated and is awaiting moderation.');
});

// Authenticated, owned-only. A hard delete is acceptable here — nothing
// references an individual Review (unlike Destination, which Review
// itself protects — see destination.controller.js).
export const deleteReview = asyncHandler(async (req, res) => {
  const result = await Review.deleteOne({ _id: req.params.id, userId: req.user._id });
  if (result.deletedCount === 0) throw new ApiError(404, 'Review not found.');
  ok(res, {}, 'Review deleted.');
});

// --- Admin (Phase 9D) — authenticate + authorize('admin'), applied by the router ---

// Only explicitly selected author/destination fields ever leave these
// handlers — never a populated User/Destination document, never a
// password hash or other private profile field. Shared by the list and
// detail views so both expose exactly the same shape.
function toAdminReviewView(r) {
  return {
    id: r._id,
    rating: r.rating,
    title: r.title,
    body: r.body,
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    author: r.userId ? { id: r.userId._id, name: r.userId.name } : null,
    destination: r.destinationId ? { id: r.destinationId._id, name: r.destinationId.name, slug: r.destinationId.slug } : null,
    moderation: r.moderation
      ? { moderatedByAdminId: r.moderation.moderatedByAdminId, moderatedAt: r.moderation.moderatedAt, reason: r.moderation.reason }
      : null,
  };
}

// A review can only move pending->published, pending->rejected,
// published->rejected, or rejected->published — the explicit matrix the
// brief asks for. Moving to a review's own current status is handled
// separately (409), not encoded as a "no-op allowed" transition here.
const REVIEW_MODERATION_TRANSITIONS = {
  pending: ['published', 'rejected'],
  published: ['rejected'],
  rejected: ['published'],
};

export const listAdminReviews = asyncHandler(async (req, res) => {
  const { status, destinationSlug, page, limit } = req.query;
  const filter = {};
  if (status !== 'all') filter.status = status;

  if (destinationSlug) {
    const destination = await Destination.findOne({ slug: destinationSlug }).select('_id').lean();
    // An unknown slug is just a filter that matches nothing — an explicit
    // empty result, not a 404; this is a list filter, not a resource
    // lookup, so there is nothing to 404 on.
    if (!destination) {
      ok(res, { items: [], pagination: { page, limit, total: 0, totalPages: 1 } });
      return;
    }
    filter.destinationId = destination._id;
  }

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: 'userId', select: 'name' })
      .populate({ path: 'destinationId', select: 'name slug' })
      .lean(),
    Review.countDocuments(filter),
  ]);

  ok(res, {
    items: reviews.map(toAdminReviewView),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

export const getAdminReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id)
    .populate({ path: 'userId', select: 'name' })
    .populate({ path: 'destinationId', select: 'name slug' })
    .lean();
  if (!review) throw new ApiError(404, 'Review not found.');
  ok(res, toAdminReviewView(review));
});

// The only way a review ever reaches `published` or `rejected` through
// this API — moderator identity and timestamp always come from the
// authenticated session and server clock, never the request body (brief
// §5, mandatory). Repeating the review's current status is a 409, not a
// silent no-op, so a client can't mistake it for a fresh moderation
// action.
export const updateReviewModerationStatus = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) throw new ApiError(404, 'Review not found.');

  const { status: toStatus, reason } = req.body;
  const fromStatus = review.status;

  if (fromStatus === toStatus) {
    throw new ApiError(409, `This review is already "${toStatus}".`);
  }
  const allowedNext = REVIEW_MODERATION_TRANSITIONS[fromStatus] || [];
  if (!allowedNext.includes(toStatus)) {
    throw new ApiError(409, `Cannot move a review from "${fromStatus}" to "${toStatus}".`);
  }

  review.status = toStatus;
  // Publishing always clears any previous rejection reason (brief §5) —
  // there is nothing left for a published review to be "rejected for".
  review.moderation = {
    moderatedByAdminId: req.user._id,
    moderatedAt: new Date(),
    reason: toStatus === 'rejected' ? reason : '',
  };
  await review.save();

  await recordAuditLog(req, {
    action: toStatus === 'published' ? 'review.publish' : 'review.reject',
    resourceType: 'Review',
    resourceId: review._id,
    summary: `${toStatus === 'published' ? 'Published' : 'Rejected'} review ${review._id} (${fromStatus} → ${toStatus}).`,
    metadata: { fromStatus, toStatus, destinationId: review.destinationId, rating: review.rating },
  });

  // Reached only after the status change has actually been saved and
  // audited — never for a validation error, a missing review, an invalid
  // transition, or a repeat of the current status (all of those return
  // before this point). createNotification() is the existing fail-safe,
  // write-and-move-on service (notification.service.js, same one Phase 8
  // booking events already use): a failure here is caught and logged
  // inside that service, and never turns this already-successful
  // moderation response into a failure, never rolls back the review, and
  // never removes the audit event just recorded above.
  //
  // The destination name is resolved here, server-side, from the review's
  // own destinationId — never trusted from the request — and is allowed
  // to be absent (a destination can be deleted independently of its
  // reviews is not possible per destination.controller.js's reference
  // guard, but this still degrades gracefully rather than assuming).
  const destination = await Destination.findById(review.destinationId).select('name').lean();
  const destinationName = destination?.name || 'this destination';
  await createNotification({
    userId: review.userId,
    type: toStatus === 'published' ? 'review.published' : 'review.rejected',
    title: toStatus === 'published' ? 'Your review was published' : 'Your review was not approved',
    // Never the rejection reason itself — that stays on the Review
    // document's moderation subdocument, reachable only through the
    // authenticated GET /reviews/my response (review.controller.js's
    // listMyReviews), never duplicated into notification data.
    message: toStatus === 'published'
      ? `Your review for ${destinationName} is now publicly visible.`
      : `Your review for ${destinationName} was not approved. Open My Reviews to see the reason.`,
    resourceType: 'Review',
    resourceId: review._id,
  });

  ok(res, review.toObject(), `Review ${toStatus}.`);
});

// Permanent, admin-only deletion — for content that should not remain in
// the system at all, distinct from `rejected` (which keeps the record,
// visible only to its author, with a stated reason). Deletes only the
// specified review; the destination, the author's account, and every
// other review are untouched. Because the public aggregate (Phase 9C) is
// computed dynamically from live Review documents, removing this one
// document immediately removes its contribution — no counter to update.
export const deleteAdminReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) throw new ApiError(404, 'Review not found.');

  await Review.deleteOne({ _id: review._id });

  await recordAuditLog(req, {
    action: 'review.delete',
    resourceType: 'Review',
    resourceId: review._id,
    summary: `Deleted review ${review._id} (was "${review.status}").`,
    metadata: { status: review.status, destinationId: review.destinationId, rating: review.rating },
  });

  ok(res, {}, 'Review deleted.');
});
