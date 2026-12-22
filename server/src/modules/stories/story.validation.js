import { z } from 'zod';
import { STORY_CATEGORY_IDS } from './story.model.js';

const sectionInputSchema = z.object({
  heading: z.string().trim().min(1).max(160),
  body: z.string().min(1).max(4000),
}).strict();

const coverImageInputSchema = z.object({
  url: z.string().trim().min(1).max(2000).refine(value => {
    if (/[\\\u0000-\u0020]/.test(value)) return false;
    if (value.startsWith('/') && !value.startsWith('//')) return true;
    try { const parsed = new URL(value); return parsed.protocol === 'https:' && !parsed.username && !parsed.password; }
    catch { return false; }
  }, 'Use a local absolute path or HTTPS image URL.').nullable().optional(),
  alt: z.string().trim().max(200).optional(),
}).strict();

// Shared by create/update — admin-only, so fields are more permissive about
// being explicitly set than the public-facing trip/favourite schemas, but
// still `.strict()` so an unrecognized field (e.g. an attempt to set
// `isPublished` outside its own dedicated meaning, or any field this schema
// doesn't know about) is rejected outright rather than silently dropped.
const storyFields = {
  title: z.string().trim().min(1, 'Title cannot be empty.').max(160).optional(),
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers and hyphens.').optional(),
  category: z.enum(STORY_CATEGORY_IDS).optional(),
  destinationSlugs: z.array(z.string().trim().min(1)).max(20).optional(),
  dek: z.string().max(400).optional(),
  sections: z.array(sectionInputSchema).max(40).optional(),
  pullQuote: z.string().max(400).optional(),
  coverImage: coverImageInputSchema.optional(),
  authorName: z.string().trim().max(120).optional(),
  featured: z.boolean().optional(),
  isPublished: z.boolean().optional(),
};

export const createStorySchema = z.object({
  ...storyFields,
  title: z.string().trim().min(1, 'Title cannot be empty.').max(160), // required on create
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers and hyphens.'),
  category: z.enum(STORY_CATEGORY_IDS),
}).strict();

export const updateStorySchema = z.object(storyFields).strict();

export const listStoriesQuerySchema = z.object({
  category: z.enum(STORY_CATEGORY_IDS).optional(),
  q: z.string().trim().max(100).optional(),
  featured: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

// Admin list view also needs to filter by publication status, which the
// public query schema above deliberately has no concept of.
export const listAdminStoriesQuerySchema = listStoriesQuerySchema.extend({
  isPublished: z.enum(['true', 'false']).optional(),
});

const objectIdPattern = /^[0-9a-fA-F]{24}$/;
export const storyIdParamSchema = z.object({
  id: z.string().regex(objectIdPattern, 'Invalid story id'),
});

export const storySlugParamSchema = z.object({
  slug: z.string().trim().min(1).max(160),
});
