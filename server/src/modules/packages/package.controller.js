import { Package } from './package.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';

export const listPackages = asyncHandler(async (req, res) => {
  const { destination, minDays, maxDays, q, page, limit } = req.query;

  const filter = { isPublished: true };
  if (destination) filter.destinationSlugs = destination;
  if (minDays) filter['duration.maxDays'] = { $gte: minDays };
  if (maxDays) filter['duration.minDays'] = { $lte: maxDays };
  if (q) filter.title = { $regex: q, $options: 'i' };

  const [items, total] = await Promise.all([
    Package.find(filter).sort({ priceAmount: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Package.countDocuments(filter),
  ]);

  ok(res, {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

export const getPackageBySlug = asyncHandler(async (req, res) => {
  const doc = await Package.findOne({ slug: req.params.slug, isPublished: true }).lean();
  if (!doc) throw new ApiError(404, `No package found for "${req.params.slug}"`);
  ok(res, doc);
});
