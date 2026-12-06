import { Destination } from './destination.model.js';
import { Trip } from '../trips/trip.model.js';
import { Favorite } from '../favorites/favorite.model.js';
import { Review } from '../reviews/review.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';

export const listDestinations = asyncHandler(async (req, res) => {
  const { region, category, season, difficulty, q, featured, sort, page, limit } = req.query;

  const filter = { isPublished: true };
  if (region.length) filter.region = { $in: region };
  if (category.length) filter.categories = { $in: category };
  if (season.length) filter.bestSeasons = { $in: season };
  if (difficulty.length) filter.difficulty = { $in: difficulty };
  if (featured) filter.featured = featured === 'true';
  if (q) filter.$text = { $search: q };

  const sortSpec = sort === 'featured' ? { featured: -1, name: 1 } : { name: 1 };

  const [items, total] = await Promise.all([
    Destination.find(filter).sort(sortSpec).skip((page - 1) * limit).limit(limit).lean(),
    Destination.countDocuments(filter),
  ]);

  ok(res, {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

export const getDestinationBySlug = asyncHandler(async (req, res) => {
  const doc = await Destination.findOne({ slug: req.params.slug, isPublished: true }).lean();
  if (!doc) throw new ApiError(404, `No destination found for "${req.params.slug}"`);
  ok(res, doc);
});

export const listFeaturedDestinations = asyncHandler(async (req, res) => {
  const items = await Destination.find({ isPublished: true, featured: true }).sort({ name: 1 }).lean();
  ok(res, { items });
});

// --- Admin (authenticate + authorize('admin'), applied by the router) ---

const ADMIN_FIELDS = [
  'slug', 'name', 'region', 'area', 'coordinates', 'categories', 'bestSeasons', 'bestMonthsNote',
  'estimatedDuration', 'budgetTier', 'styles', 'companions', 'difficulty', 'hiddenGem', 'tagline',
  'description', 'highlights', 'culture', 'food', 'practicalInformation', 'relatedDestinationSlugs',
  'images', 'featured', 'isPublished',
];

// Never `$set: req.body` — built field-by-field from an explicit allowlist,
// same pattern as every other admin/user-facing write path in this codebase.
function pickDestinationFields(body) {
  const picked = {};
  for (const key of ADMIN_FIELDS) if (body[key] !== undefined) picked[key] = body[key];
  return picked;
}

export const listAdminDestinations = asyncHandler(async (req, res) => {
  const { region, q, featured, isPublished, sort, page, limit } = req.query;
  const filter = {};
  if (region.length) filter.region = { $in: region };
  if (featured) filter.featured = featured === 'true';
  if (isPublished) filter.isPublished = isPublished === 'true';
  if (q) filter.$text = { $search: q };

  const sortSpec = sort === 'featured' ? { featured: -1, name: 1 } : sort === 'updatedAt' ? { updatedAt: -1 } : { name: 1 };

  const [items, total] = await Promise.all([
    Destination.find(filter).sort(sortSpec).skip((page - 1) * limit).limit(limit).lean(),
    Destination.countDocuments(filter),
  ]);

  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const getAdminDestination = asyncHandler(async (req, res) => {
  const doc = await Destination.findById(req.params.id).lean();
  if (!doc) throw new ApiError(404, 'Destination not found.');
  ok(res, doc);
});

export const createDestination = asyncHandler(async (req, res) => {
  const fields = pickDestinationFields(req.body);

  let destination;
  try {
    destination = await Destination.create(fields);
  } catch (err) {
    if (err.code === 11000) throw new ApiError(400, `A destination with slug "${fields.slug}" already exists.`);
    throw err;
  }
  await recordAuditLog(req, { action: 'destination.create', resourceType: 'Destination', resourceId: destination._id, summary: `Created destination "${destination.name}".` });
  ok(res, destination.toObject(), 'Destination created.', 201);
});

export const updateDestination = asyncHandler(async (req, res) => {
  const destination = await Destination.findById(req.params.id);
  if (!destination) throw new ApiError(404, 'Destination not found.');

  const fields = pickDestinationFields(req.body);
  const publicationChanged = fields.isPublished !== undefined && fields.isPublished !== destination.isPublished;
  Object.assign(destination, fields);

  try {
    await destination.save();
  } catch (err) {
    if (err.code === 11000) throw new ApiError(400, `A destination with slug "${fields.slug}" already exists.`);
    throw err;
  }

  await recordAuditLog(req, {
    action: publicationChanged ? (destination.isPublished ? 'destination.publish' : 'destination.unpublish') : 'destination.update',
    resourceType: 'Destination',
    resourceId: destination._id,
    summary: `Updated destination "${destination.name}".`,
    metadata: { changedFields: Object.keys(fields) },
  });
  ok(res, destination.toObject(), 'Destination updated.');
});

// A destination may be referenced by a trip's stop snapshot, a user's
// favourite, or (Phase 9B) a review — deleting it out from under any of
// these would orphan real user data (a dangling destinationId, or a trip
// stop whose destination can no longer be resolved for new edits). Per the
// brief: prefer unpublishing where a record is referenced; only allow a
// hard delete when nothing actually depends on it. Reviews are never
// cascade-deleted to make room for a destination delete — the destination
// is protected instead, same as every other reference type here.
export const deleteDestination = asyncHandler(async (req, res) => {
  const destination = await Destination.findById(req.params.id);
  if (!destination) throw new ApiError(404, 'Destination not found.');

  const [tripRefCount, favoriteRefCount, reviewRefCount] = await Promise.all([
    Trip.countDocuments({ 'days.stops.destinationId': destination._id }),
    Favorite.countDocuments({ destinationId: destination._id }),
    Review.countDocuments({ destinationId: destination._id }),
  ]);
  if (tripRefCount > 0 || favoriteRefCount > 0 || reviewRefCount > 0) {
    throw new ApiError(
      409,
      'This destination is referenced by existing trips, favourites, or reviews — unpublish it instead of deleting it.',
      [{ tripRefCount, favoriteRefCount, reviewRefCount }],
    );
  }

  await Destination.deleteOne({ _id: destination._id });
  await recordAuditLog(req, { action: 'destination.delete', resourceType: 'Destination', resourceId: destination._id, summary: `Deleted destination "${destination.name}".` });
  ok(res, {}, 'Destination deleted.');
});
