import { Package } from './package.model.js';
import { Trip } from '../trips/trip.model.js';
import { BookingRequest } from '../booking-requests/bookingRequest.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';
import { escapeRegex } from '../../utils/escapeRegex.js';

export const listPackages = asyncHandler(async (req, res) => {
  const { destination, minDays, maxDays, q, page, limit } = req.query;

  const filter = { isPublished: true };
  if (destination) filter.destinationSlugs = destination;
  if (minDays) filter['duration.maxDays'] = { $gte: minDays };
  if (maxDays) filter['duration.minDays'] = { $lte: maxDays };
  if (q) filter.title = { $regex: escapeRegex(q), $options: 'i' };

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

// --- Admin (authenticate + authorize('admin'), applied by the router) ---

const ADMIN_FIELDS = [
  'slug', 'title', 'destinationSlugs', 'operator', 'priceVerifiedAt', 'priceValidUntil',
  'priceAmount', 'currency', 'priceBasis', 'priceQualifier', 'durationLabel', 'duration',
  'departureContext', 'inclusions', 'exclusions', 'caveats', 'membershipEligibility',
  'availabilityStatus', 'isPublished',
];
// Deliberately NOT in ADMIN_FIELDS: `bookingMode`. The model locks it to a
// single enum value ('inquiry-only') already; this list never even offers
// a path to attempt setting it to anything else (brief §6: never fake
// instant booking).

function pickPackageFields(body) {
  const picked = {};
  for (const key of ADMIN_FIELDS) if (body[key] !== undefined) picked[key] = body[key];
  return picked;
}

export const listAdminPackages = asyncHandler(async (req, res) => {
  const { destination, q, isPublished, availabilityStatus, page, limit } = req.query;
  const filter = {};
  if (destination) filter.destinationSlugs = destination;
  if (isPublished) filter.isPublished = isPublished === 'true';
  if (availabilityStatus) filter.availabilityStatus = availabilityStatus;
  if (q) filter.title = { $regex: escapeRegex(q), $options: 'i' };

  const [items, total] = await Promise.all([
    Package.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Package.countDocuments(filter),
  ]);

  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const getAdminPackage = asyncHandler(async (req, res) => {
  const doc = await Package.findById(req.params.id).lean();
  if (!doc) throw new ApiError(404, 'Package not found.');
  ok(res, doc);
});

export const createPackage = asyncHandler(async (req, res) => {
  const fields = pickPackageFields(req.body);

  let pkg;
  try {
    pkg = await Package.create(fields);
  } catch (err) {
    if (err.code === 11000) throw new ApiError(400, `A package with slug "${fields.slug}" already exists.`);
    throw err;
  }
  await recordAuditLog(req, { action: 'package.create', resourceType: 'Package', resourceId: pkg._id, summary: `Created package "${pkg.title}".` });
  ok(res, pkg.toObject(), 'Package created.', 201);
});

export const updatePackage = asyncHandler(async (req, res) => {
  const pkg = await Package.findById(req.params.id);
  if (!pkg) throw new ApiError(404, 'Package not found.');

  const fields = pickPackageFields(req.body);
  const priceChanged = fields.priceAmount !== undefined && fields.priceAmount !== pkg.priceAmount;
  Object.assign(pkg, fields);

  try {
    await pkg.save();
  } catch (err) {
    if (err.code === 11000) throw new ApiError(400, `A package with slug "${fields.slug}" already exists.`);
    throw err;
  }

  await recordAuditLog(req, {
    action: priceChanged ? 'package.price-change' : 'package.update',
    resourceType: 'Package',
    resourceId: pkg._id,
    summary: `Updated package "${pkg.title}".`,
    metadata: { changedFields: Object.keys(fields) },
  });
  ok(res, pkg.toObject(), 'Package updated.');
});

// Packages are referenced from a trip only by slug (Trip.packages[].
// packageId is a plain string, not an ObjectId ref — see trip.model.js),
// so deleting one never leaves a dangling reference the way deleting a
// referenced Destination would. Still refused if any trip currently lists
// it, for the same "prefer unpublishing a referenced record" reasoning the
// brief applies to destinations. A BookingRequest, by contrast, holds a
// real ObjectId reference (packageId) to this document — Phase 8 §19 is
// explicit that a package with a booking-request reference must not be
// hard-deleted in a way that breaks that request's history, even though
// the request's own packageSnapshot would stay independently readable —
// the live reference itself is what's guarded against here, not just the
// readability of historical data.
export const deletePackage = asyncHandler(async (req, res) => {
  const pkg = await Package.findById(req.params.id);
  if (!pkg) throw new ApiError(404, 'Package not found.');

  const [tripRefCount, bookingRequestRefCount] = await Promise.all([
    Trip.countDocuments({ 'packages.packageId': pkg.slug }),
    BookingRequest.countDocuments({ packageId: pkg._id }),
  ]);
  if (tripRefCount > 0 || bookingRequestRefCount > 0) {
    throw new ApiError(
      409,
      'This package is referenced by existing trips or booking requests — unpublish it instead of deleting it.',
      [{ tripRefCount, bookingRequestRefCount }],
    );
  }

  await Package.deleteOne({ _id: pkg._id });
  await recordAuditLog(req, { action: 'package.delete', resourceType: 'Package', resourceId: pkg._id, summary: `Deleted package "${pkg.title}".` });
  ok(res, {}, 'Package deleted.');
});
