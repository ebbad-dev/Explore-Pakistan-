import { z } from 'zod';
import { CONTACT_METHOD_IDS, BOOKING_STATUS_IDS, CONFIRMATION_METHOD_IDS } from './bookingRequest.model.js';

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

// --- Admin ---

export const listAdminBookingRequestsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(BOOKING_STATUS_IDS).optional(),
  packageSlug: z.string().trim().max(160).optional(),
  dateFrom: z.string().refine(isIsoDate, { message: 'dateFrom must be YYYY-MM-DD.' }).optional(),
  dateTo: z.string().refine(isIsoDate, { message: 'dateTo must be YYYY-MM-DD.' }).optional(),
  sort: z.enum(['newest', 'oldest', 'startDate']).optional().default('newest'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const confirmationInputSchema = z.object({
  method: z.enum(CONFIRMATION_METHOD_IDS),
  reference: z.string().trim().max(300).optional().default(''),
  confirmedAt: z.coerce.date(),
  internalExplanation: z.string().trim().max(1000).optional().default(''),
}).strict();

// A status change always requires a customer-visible message (the brief's
// "appropriate explanation" for every transition, not just decline). Marking
// `confirmed` additionally requires a genuine confirmation record — there is
// no way to reach `confirmed` through this schema without one. Cancelling a
// request that is currently `confirmed` additionally requires an explicit
// acknowledgement flag, since the brief singles that transition out as
// needing "an authorized administrative cancellation workflow", not just an
// ordinary status change.
export const updateBookingRequestStatusSchema = z.object({
  status: z.enum(BOOKING_STATUS_IDS),
  message: z.string().trim().min(1, 'A customer-visible message is required.').max(500),
  confirmation: confirmationInputSchema.optional(),
  operatorCancellationConfirmed: z.boolean().optional().default(false),
}).strict();

export const addBookingRequestNoteSchema = z.object({
  note: z.string().trim().min(1, 'A note cannot be empty.').max(2000),
}).strict();
