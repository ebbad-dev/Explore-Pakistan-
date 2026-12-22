import { Story } from './story.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';

// --- Public (no auth) ---

export const listStories = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { category, q, featured, page, limit } = req.query;
  const filter = { isPublished: true };
  if (category) filter.category = category;
  if (featured) filter.featured = featured === 'true';
  if (q) filter.$text = { $search: q };

  const [items, total] = await Promise.all([
    Story.find(filter).sort({ publishedAt: -1, createdAt: -1, slug: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Story.countDocuments(filter),
  ]);

  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const getStoryBySlug = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const doc = await Story.findOne({ slug: req.params.slug, isPublished: true }).lean();
  if (!doc) throw new ApiError(404, `No story found for "${req.params.slug}"`);
  ok(res, doc);
});

// --- Admin (authenticate + authorize('admin'), applied by the router) ---

export const listAdminStories = asyncHandler(async (req, res) => {
  const { category, q, featured, isPublished, page, limit } = req.query;
  const filter = {};
  if (category) filter.category = category;
  if (featured) filter.featured = featured === 'true';
  if (isPublished) filter.isPublished = isPublished === 'true';
  if (q) filter.$text = { $search: q };

  const [items, total] = await Promise.all([
    Story.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Story.countDocuments(filter),
  ]);

  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const getAdminStory = asyncHandler(async (req, res) => {
  const doc = await Story.findById(req.params.id).lean();
  if (!doc) throw new ApiError(404, 'Story not found.');
  ok(res, doc);
});

// Explicit allowlist, never `$set: req.body` — matches the pattern every
// other admin/user-facing write path in this codebase already uses.
function pickStoryFields(body) {
  const fields = ['title', 'slug', 'category', 'destinationSlugs', 'dek', 'sections', 'pullQuote', 'coverImage', 'authorName', 'featured', 'isPublished'];
  const picked = {};
  for (const key of fields) if (body[key] !== undefined) picked[key] = body[key];
  return picked;
}

export const createStory = asyncHandler(async (req, res) => {
  const fields = pickStoryFields(req.body);
  if (fields.isPublished !== false) fields.publishedAt = new Date();

  let story;
  try {
    story = await Story.create(fields);
  } catch (err) {
    if (err.code === 11000) throw new ApiError(400, `A story with slug "${fields.slug}" already exists.`);
    throw err;
  }
  await recordAuditLog(req, { action: 'story.create', resourceType: 'Story', resourceId: story._id, summary: `Created story "${story.title}".` });
  ok(res, story.toObject(), 'Story created.', 201);
});

export const updateStory = asyncHandler(async (req, res) => {
  const story = await Story.findById(req.params.id);
  if (!story) throw new ApiError(404, 'Story not found.');

  const fields = pickStoryFields(req.body);
  const wasPublished = story.isPublished;
  Object.assign(story, fields);
  // publishedAt is set the first time a story becomes published, and left
  // alone on every subsequent edit — it marks when it first went live, not
  // "last saved".
  if (!wasPublished && story.isPublished && !story.publishedAt) story.publishedAt = new Date();

  try {
    await story.save();
  } catch (err) {
    if (err.code === 11000) throw new ApiError(400, `A story with slug "${fields.slug}" already exists.`);
    throw err;
  }
  await recordAuditLog(req, { action: 'story.update', resourceType: 'Story', resourceId: story._id, summary: `Updated story "${story.title}".` });
  ok(res, story.toObject(), 'Story updated.');
});

export const deleteStory = asyncHandler(async (req, res) => {
  const story = await Story.findByIdAndDelete(req.params.id);
  if (!story) throw new ApiError(404, 'Story not found.');
  await recordAuditLog(req, { action: 'story.delete', resourceType: 'Story', resourceId: story._id, summary: `Deleted story "${story.title}".` });
  ok(res, {}, 'Story deleted.');
});
