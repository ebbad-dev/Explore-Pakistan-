import { z } from 'zod';
import { DESTINATION_ENUMS } from './destination.model.js';

const csvEnum = (ids) => z
  .string()
  .optional()
  .transform((v) => (v ? v.split(',').filter(Boolean) : []))
  .refine((arr) => arr.every((x) => ids.includes(x)), { message: `Must be one of: ${ids.join(', ')}` });

export const listDestinationsQuerySchema = z.object({
  region: csvEnum(DESTINATION_ENUMS.REGION_IDS),
  category: csvEnum(DESTINATION_ENUMS.CATEGORY_IDS),
  season: csvEnum(DESTINATION_ENUMS.SEASON_IDS),
  difficulty: csvEnum(DESTINATION_ENUMS.DIFFICULTY_IDS),
  q: z.string().trim().max(100).optional(),
  featured: z.enum(['true', 'false']).optional(),
  sort: z.enum(['name', 'featured']).optional().default('name'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(12),
});

// --- Admin ---

const imageInputSchema = z.object({
  url: z.string().trim().min(1).max(2000),
  alt: z.string().trim().min(1, 'Every image needs descriptive alt text.').max(300),
  order: z.coerce.number().int().min(0).optional(),
  provider: z.enum(['local', 'cloudinary']).optional(),
  providerPublicId: z.string().trim().max(300).nullable().optional(),
  licenseUrl: z.string().trim().max(2000).nullable().optional(),
  credit: z.string().trim().max(300).nullable().optional(),
}).strict();

const coordinatesInputSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
}).strict();

const durationInputSchema = z.object({
  minDays: z.coerce.number().int().min(1),
  maxDays: z.coerce.number().int().min(1),
}).strict().refine((d) => d.minDays <= d.maxDays, { message: 'minDays cannot exceed maxDays.' });

// Shared by create/update, admin-only — `.strict()` so an unrecognized
// field (e.g. an attempt to set a protected/nonexistent property) is
// rejected outright, same defense pattern as every other admin schema in
// this codebase.
const destinationFields = {
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers and hyphens.').optional(),
  name: z.string().trim().min(1, 'Name cannot be empty.').max(160).optional(),
  region: z.enum(DESTINATION_ENUMS.REGION_IDS).optional(),
  area: z.string().trim().max(200).optional(),
  coordinates: coordinatesInputSchema.optional(),
  categories: z.array(z.enum(DESTINATION_ENUMS.CATEGORY_IDS)).min(1, 'Choose at least one category.').optional(),
  bestSeasons: z.array(z.enum(DESTINATION_ENUMS.SEASON_IDS)).optional(),
  bestMonthsNote: z.string().max(300).optional(),
  estimatedDuration: durationInputSchema.optional(),
  budgetTier: z.enum(DESTINATION_ENUMS.BUDGET_IDS).optional(),
  styles: z.array(z.enum(DESTINATION_ENUMS.STYLE_IDS)).optional(),
  companions: z.array(z.enum(DESTINATION_ENUMS.COMPANION_IDS)).optional(),
  difficulty: z.enum(DESTINATION_ENUMS.DIFFICULTY_IDS).optional(),
  hiddenGem: z.boolean().optional(),
  tagline: z.string().max(300).optional(),
  description: z.array(z.string().max(2000)).max(20).optional(),
  highlights: z.array(z.string().max(300)).max(20).optional(),
  culture: z.string().max(3000).optional(),
  food: z.string().max(3000).optional(),
  practicalInformation: z.array(z.string().max(500)).max(20).optional(),
  relatedDestinationSlugs: z.array(z.string().trim().min(1)).max(10).optional(),
  images: z.array(imageInputSchema).max(20).optional(),
  featured: z.boolean().optional(),
  isPublished: z.boolean().optional(),
};

export const createDestinationSchema = z.object({
  ...destinationFields,
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers and hyphens.'),
  name: z.string().trim().min(1, 'Name cannot be empty.').max(160),
  region: z.enum(DESTINATION_ENUMS.REGION_IDS),
  coordinates: coordinatesInputSchema,
  categories: z.array(z.enum(DESTINATION_ENUMS.CATEGORY_IDS)).min(1, 'Choose at least one category.'),
  estimatedDuration: durationInputSchema,
}).strict();

export const updateDestinationSchema = z.object(destinationFields).strict();

export const listAdminDestinationsQuerySchema = z.object({
  region: csvEnum(DESTINATION_ENUMS.REGION_IDS),
  q: z.string().trim().max(100).optional(),
  featured: z.enum(['true', 'false']).optional(),
  isPublished: z.enum(['true', 'false']).optional(),
  sort: z.enum(['name', 'featured', 'updatedAt']).optional().default('updatedAt'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const objectIdPattern = /^[0-9a-fA-F]{24}$/;
export const destinationIdParamSchema = z.object({
  id: z.string().regex(objectIdPattern, 'Invalid destination id'),
});
