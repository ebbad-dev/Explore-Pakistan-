import { z } from 'zod';
import { PACKAGE_ENUMS } from './package.model.js';

export const listPackagesQuerySchema = z.object({
  destination: z.string().trim().optional(), // destination slug
  minDays: z.coerce.number().int().min(1).optional(),
  maxDays: z.coerce.number().int().min(1).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(12),
});

// --- Admin ---

const operatorInputSchema = z.object({
  name: z.string().trim().min(1, 'Operator name is required.').max(200),
  // Business constraint from the brief: never a fabricated operator, and
  // always a real, verifiable https:// source — not optional, not
  // loosened for an admin form either.
  sourceUrl: z.string().trim().regex(/^https:\/\//, 'Operator source URL must start with https://').max(2000),
}).strict();

const durationInputSchema = z.object({
  minDays: z.coerce.number().int().min(1),
  maxDays: z.coerce.number().int().min(1),
}).strict().refine((d) => d.minDays <= d.maxDays, { message: 'minDays cannot exceed maxDays.' });

// `.strict()` throughout, matching every other admin schema — an admin
// cannot set bookingMode to anything but what the model itself already
// locks to a single value ('inquiry-only'), because it is simply never a
// field this schema accepts at all.
const packageFields = {
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers and hyphens.').optional(),
  title: z.string().trim().min(1, 'Title cannot be empty.').max(200).optional(),
  destinationSlugs: z.array(z.string().trim().min(1)).min(1, 'Choose at least one destination.').max(20).optional(),
  operator: operatorInputSchema.optional(),
  priceVerifiedAt: z.coerce.date().optional(),
  priceValidUntil: z.coerce.date().nullable().optional(),
  priceAmount: z.coerce.number().min(0).optional(),
  currency: z.string().trim().length(3).optional(),
  priceBasis: z.enum(PACKAGE_ENUMS.PRICE_BASIS_IDS).optional(),
  priceQualifier: z.enum(PACKAGE_ENUMS.PRICE_QUALIFIER_IDS).optional(),
  durationLabel: z.string().trim().min(1).max(100).optional(),
  duration: durationInputSchema.optional(),
  departureContext: z.string().max(300).optional(),
  inclusions: z.array(z.string().max(300)).max(30).optional(),
  exclusions: z.array(z.string().max(300)).max(30).optional(),
  caveats: z.array(z.string().max(300)).max(30).optional(),
  membershipEligibility: z.array(z.enum(PACKAGE_ENUMS.MEMBERSHIP_PLAN_IDS)).optional(),
  availabilityStatus: z.enum(PACKAGE_ENUMS.AVAILABILITY_STATUS_IDS).optional(),
  isPublished: z.boolean().optional(),
};

export const createPackageSchema = z.object({
  ...packageFields,
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers and hyphens.'),
  title: z.string().trim().min(1, 'Title cannot be empty.').max(200),
  destinationSlugs: z.array(z.string().trim().min(1)).min(1, 'Choose at least one destination.').max(20),
  operator: operatorInputSchema,
  priceVerifiedAt: z.coerce.date(),
  priceAmount: z.coerce.number().min(0),
  durationLabel: z.string().trim().min(1).max(100),
  duration: durationInputSchema,
}).strict();

export const updatePackageSchema = z.object(packageFields).strict();

export const listAdminPackagesQuerySchema = z.object({
  destination: z.string().trim().optional(),
  q: z.string().trim().max(100).optional(),
  isPublished: z.enum(['true', 'false']).optional(),
  availabilityStatus: z.enum(PACKAGE_ENUMS.AVAILABILITY_STATUS_IDS).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const objectIdPattern = /^[0-9a-fA-F]{24}$/;
export const packageIdParamSchema = z.object({
  id: z.string().regex(objectIdPattern, 'Invalid package id'),
});
