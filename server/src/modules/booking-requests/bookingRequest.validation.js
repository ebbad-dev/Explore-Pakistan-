import { z } from 'zod';
import { CONTACT_METHOD_IDS } from './bookingRequest.model.js';

const isIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);

// .strict() throughout — an attempt to also send userId/requestNumber/
// status/price/operator/publication fields is rejected outright (400),
// never silently dropped. The only package reference accepted is a plain
// slug string; the server resolves the real document itself (brief §5).
export const createBookingRequestSchema = z
  .object({
    packageSlug: z.string().trim().min(1).max(160),
    startDate: z.string().refine(isIsoDate, { message: 'startDate must be YYYY-MM-DD.' }),
    endDate: z.string().refine(isIsoDate, { message: 'endDate must be YYYY-MM-DD.' }),
    travelerCount: z.coerce.number().int().min(1).max(50),
    flexibleDates: z.boolean().optional().default(false),
    customerPhone: z.string().trim().max(30).optional().default(''),
    preferredContactMethod: z.enum(CONTACT_METHOD_IDS),
    additionalRequirements: z.string().trim().max(1000).optional().default(''),
  })
  .strict()
  .refine((v) => v.startDate <= v.endDate, { message: 'startDate cannot be after endDate.', path: ['endDate'] })
  .refine((v) => (v.preferredContactMethod === 'email') || v.customerPhone.length > 0, {
    message: 'A phone number is required for this contact method.',
    path: ['customerPhone'],
  });

export const listMyBookingRequestsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const objectIdPattern = /^[0-9a-fA-F]{24}$/;
export const bookingRequestIdParamSchema = z.object({
  id: z.string().regex(objectIdPattern, 'Invalid booking request id'),
});

export const cancelBookingRequestSchema = z.object({
  reason: z.string().trim().max(500).optional().default(''),
}).strict();

// Not a request body — the Idempotency-Key header is validated separately
// in the controller (headers aren't run through the body Zod schema), but
// kept here so the acceptable shape is defined in one place.
export const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;
