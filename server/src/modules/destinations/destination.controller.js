import { Destination } from './destination.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';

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
