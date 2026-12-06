import { Favorite } from './favorite.model.js';
import { Destination } from '../destinations/destination.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';

// Returns full destination records (same shape GET /destinations/:slug
// returns, so the frontend's existing normalizeDestination() needs no
// special case for favourites), newest-favourited first. A destination
// that's since been unpublished still appears here if it was favourited
// while published — its public listing is filtered, not this one, since a
// user's own saved list is theirs to keep seeing. The rare case of the
// Destination itself having been removed entirely (never happens via any
// current admin tooling) is filtered out defensively rather than crashing.
export const listFavorites = asyncHandler(async (req, res) => {
  const favorites = await Favorite.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
  const destinationIds = favorites.map((f) => f.destinationId);
  const destinations = await Destination.find({ _id: { $in: destinationIds } }).lean();
  const byId = new Map(destinations.map((d) => [d._id.toString(), d]));

  const items = favorites
    .map((f) => {
      const destination = byId.get(f.destinationId.toString());
      return destination ? { ...destination, favoritedAt: f.createdAt } : null;
    })
    .filter(Boolean);

  ok(res, { items });
});

export const addFavorite = asyncHandler(async (req, res) => {
  const { destinationSlug } = req.params;
  const destination = await Destination.findOne({ slug: destinationSlug, isPublished: true }).lean();
  if (!destination) throw new ApiError(404, `No destination found for "${destinationSlug}"`);

  let favorite;
  try {
    favorite = await Favorite.create({ userId: req.user._id, destinationId: destination._id, destinationSlug: destination.slug });
  } catch (err) {
    // Already favourited (including a race between two concurrent
    // requests) — idempotent, not an error; return the existing record.
    if (err?.code === 11000) {
      favorite = await Favorite.findOne({ userId: req.user._id, destinationId: destination._id }).lean();
    } else {
      throw err;
    }
  }

  ok(res, { ...destination, favoritedAt: favorite.createdAt }, 'Saved to favourites.', 201);
});

export const removeFavorite = asyncHandler(async (req, res) => {
  const { destinationSlug } = req.params;
  // Deletes by the denormalized slug directly — no destination lookup
  // needed, so unfavoriting still works even for a destination that's
  // since been removed entirely. Repeated removal is a no-op, not an error.
  await Favorite.deleteOne({ userId: req.user._id, destinationSlug });
  ok(res, {}, 'Removed from favourites.');
});
