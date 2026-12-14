import crypto from 'node:crypto';
import { Trip } from './trip.model.js';
import { Destination } from '../destinations/destination.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { assertTripLimit } from '../memberships/membership.service.js';

const genId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

// Every stop in `days` arrives with only a destinationSlug (what the
// client knows) — resolve each one against the real Destination
// collection and attach {destinationId, destinationName}, rejecting the
// whole request if any slug doesn't resolve to a real destination. One
// query for every slug across every day, not one query per stop.
async function resolveDays(days) {
  if (!days) return undefined;
  const slugs = [...new Set(days.flatMap((d) => d.stops.map((s) => s.destinationSlug)))];
  if (slugs.length === 0) return days.map((d) => ({ ...d, stops: [] }));

  const found = await Destination.find({ slug: { $in: slugs } }).select('slug name').lean();
  const bySlug = new Map(found.map((d) => [d.slug, d]));
  const missing = slugs.filter((s) => !bySlug.has(s));
  if (missing.length) {
    throw new ApiError(400, `Unknown destination(s): ${missing.join(', ')}`, missing.map((slug) => ({ field: 'destinationSlug', slug })));
  }

  return days.map((day) => ({
    ...day,
    stops: day.stops.map((stop) => {
      const dest = bySlug.get(stop.destinationSlug);
      return { ...stop, destinationId: dest._id, destinationName: dest.name };
    }),
  }));
}

// Builds the exact set of fields a create/update body is allowed to touch,
// never assigning req.body wholesale — matches the pattern users.controller.js
// established in Phase 5. `days` is handled separately (needs the async
// destination resolution above).
function pickTripFields(body) {
  const fields = ['title', 'startCity', 'startDate', 'season', 'groupSize', 'budgetTarget', 'style', 'interests', 'notes', 'costs', 'packages'];
  const picked = {};
  for (const key of fields) if (body[key] !== undefined) picked[key] = body[key];
  return picked;
}

export const listTrips = asyncHandler(async (req, res) => {
  const { page, limit } = req.query;
  const filter = { userId: req.user._id };

  const [items, total] = await Promise.all([
    Trip.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Trip.countDocuments(filter),
  ]);

  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const createTrip = asyncHandler(async (req, res) => {
  await assertTripLimit(req.user._id, Trip);
  const fields = pickTripFields(req.body);
  const days = await resolveDays(req.body.days);

  const trip = await Trip.create({ ...fields, ...(days ? { days } : {}), userId: req.user._id });
  ok(res, trip.toObject(), 'Trip created.', 201);
});

export const getTrip = asyncHandler(async (req, res) => {
  // Same 404 regardless of "doesn't exist" vs "belongs to someone else" —
  // never reveals that a given id belongs to another account.
  const trip = await Trip.findOne({ _id: req.params.id, userId: req.user._id }).lean();
  if (!trip) throw new ApiError(404, 'Trip not found.');
  ok(res, trip);
});

export const updateTrip = asyncHandler(async (req, res) => {
  const trip = await Trip.findOne({ _id: req.params.id, userId: req.user._id });
  if (!trip) throw new ApiError(404, 'Trip not found.');

  const fields = pickTripFields(req.body);
  Object.assign(trip, fields);
  if (req.body.days !== undefined) {
    trip.days = await resolveDays(req.body.days);
  }

  await trip.save();
  ok(res, trip.toObject(), 'Trip updated.');
});

export const deleteTrip = asyncHandler(async (req, res) => {
  const result = await Trip.deleteOne({ _id: req.params.id, userId: req.user._id });
  if (result.deletedCount === 0) throw new ApiError(404, 'Trip not found.');
  ok(res, {}, 'Trip deleted.');
});

export const duplicateTrip = asyncHandler(async (req, res) => {
  const source = await Trip.findOne({ _id: req.params.id, userId: req.user._id }).lean();
  if (!source) throw new ApiError(404, 'Trip not found.');
  await assertTripLimit(req.user._id, Trip);

  // Fresh ids throughout, and never copy _id/timestamps/sourceLocalId —
  // a duplicate is a brand-new trip that happens to start with the same
  // content, not a second pointer to the same guest-import dedupe slot.
  const { _id, createdAt, updatedAt, sourceLocalId, userId, ...rest } = source;
  const duplicate = await Trip.create({
    ...rest,
    userId: req.user._id,
    title: `${source.title} (copy)`,
    days: source.days.map((day) => ({ ...day, id: genId('day'), stops: day.stops.map((stop) => ({ ...stop, id: genId('stop') })) })),
  });

  ok(res, duplicate.toObject(), 'Trip duplicated.', 201);
});

// Guest-data import (milestone G) — each local trip's own client-generated
// `id` is stored as sourceLocalId, which the model indexes uniquely per
// user (partial index, see trip.model.js). That makes this endpoint safe
// to call more than once for the same local trip, including two
// concurrent calls: the second either finds the already-imported trip up
// front or hits the unique-index error, and either way reports it as
// already imported rather than creating a duplicate. One bad/invalid
// local trip never aborts the rest of the batch — each is attempted
// independently and failures are reported individually so the caller can
// decide what to do with its original (unimported) local copy.
export const importTrips = asyncHandler(async (req, res) => {
  const results = { imported: [], skipped: [], failed: [] };

  for (const item of req.body.trips) {
    const { id: sourceLocalId, ...fields } = item;
    try {
      const existing = await Trip.findOne({ userId: req.user._id, sourceLocalId }).lean();
      if (existing) {
        results.skipped.push({ sourceLocalId, tripId: existing._id, reason: 'Already imported.' });
        continue;
      }

      // Checked per item (not once for the whole batch) so a plan's trip
      // limit is respected exactly — the first N importable trips that
      // fit succeed, and the rest are reported as individually failed
      // rather than aborting the whole import.
      await assertTripLimit(req.user._id, Trip);

      const picked = pickTripFields(fields);
      const days = await resolveDays(fields.days);
      const trip = await Trip.create({ ...picked, ...(days ? { days } : {}), userId: req.user._id, sourceLocalId });
      results.imported.push({ sourceLocalId, tripId: trip._id, trip: trip.toObject() });
    } catch (err) {
      if (err?.code === 11000) {
        const existing = await Trip.findOne({ userId: req.user._id, sourceLocalId }).lean();
        results.skipped.push({ sourceLocalId, tripId: existing?._id, reason: 'Already imported.' });
        continue;
      }
      results.failed.push({ sourceLocalId, reason: err instanceof ApiError ? err.message : 'Could not import this trip.' });
    }
  }

  ok(res, results, 'Import finished.');
});
