import { Review } from './review.model.js';
import { Destination } from '../destinations/destination.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';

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
