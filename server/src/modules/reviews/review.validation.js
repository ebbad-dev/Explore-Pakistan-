import { z } from 'zod';

const objectIdPattern = /^[0-9a-fA-F]{24}$/;

// .strict() throughout — userId/destinationId/status/moderation/average
// rating or any other internal field is rejected outright (400), never
// silently dropped. The only destination reference accepted is a plain
// slug string; the server resolves the real document itself.
export const createReviewSchema = z
  .object({
    destinationSlug: z.string().trim().min(1).max(200),
    rating: z.number().int('rating must be a whole number from 1 through 5.').min(1).max(5),
    title: z.string().trim().max(120).optional().default(''),
    body: z.string().trim().max(2000).optional().default(''),
  })
  .strict();

export const updateReviewSchema = z
  .object({
    rating: z.number().int('rating must be a whole number from 1 through 5.').min(1).max(5).optional(),
    title: z.string().trim().max(120).optional(),
    body: z.string().trim().max(2000).optional(),
  })
  .strict()
  .refine((v) => v.rating !== undefined || v.title !== undefined || v.body !== undefined, {
    message: 'At least one of rating, title, or body must be provided.',
  });

export const reviewIdParamSchema = z.object({
  id: z.string().regex(objectIdPattern, 'Invalid review id'),
});

export const destinationSlugParamSchema = z.object({
  slug: z.string().trim().min(1).max(200),
});

export const listDestinationReviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
  sort: z.enum(['newest', 'highest', 'lowest']).optional().default('newest'),
});

export const listMyReviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

// --- Admin (Phase 9D) ---

export const listAdminReviewsQuerySchema = z.object({
  status: z.enum(['pending', 'published', 'rejected', 'all']).optional().default('pending'),
  destinationSlug: z.string().trim().min(1).max(200).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

// Only the two statuses an administrator can actually move a review to —
// 'pending' is never a valid target here, matching the brief's transition
// table. `.strict()` so moderatedByAdminId/moderatedAt/userId/destinationId/
// moderation/createdAt/updatedAt are rejected outright, never silently
// dropped. A rejection reason is mandatory, non-whitespace, and capped at
// 500 chars — `.trim()` runs before `.min(1)`, so a whitespace-only reason
// becomes an empty string and is caught by the same check as an absent one.
export const updateReviewModerationStatusSchema = z
  .object({
    status: z.enum(['published', 'rejected']),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((v) => v.status !== 'rejected' || (v.reason !== undefined && v.reason.length > 0), {
    message: 'A non-empty rejection reason is required when rejecting a review.',
    path: ['reason'],
  });
