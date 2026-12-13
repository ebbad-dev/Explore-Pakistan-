import { z } from 'zod';
import { CONTACT_METHOD_IDS, SUPPLIER_ENQUIRY_STATUS_IDS } from './supplierEnquiry.model.js';

const isIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const objectIdPattern = /^[0-9a-fA-F]{24}$/;

// .strict() throughout — supplierId is the only supplier reference
// accepted; the server resolves and snapshots the real document itself.
// No price, availability or confirmation field exists to even attempt to
// pass here (see supplierEnquiry.model.js's comment on why there's no
// 'confirmed' status at all).
export const createSupplierEnquirySchema = z
  .object({
    supplierId: z.string().regex(objectIdPattern, 'Invalid supplier id'),
    startDate: z.string().refine(isIsoDate, { message: 'startDate must be YYYY-MM-DD.' }),
    endDate: z.string().refine(isIsoDate, { message: 'endDate must be YYYY-MM-DD.' }),
    travelerCount: z.coerce.number().int().min(1).max(50),
    flexibleDates: z.boolean().optional().default(false),
    customerPhone: z.string().trim().max(30).optional().default(''),
    preferredContactMethod: z.enum(CONTACT_METHOD_IDS),
    serviceRequirements: z.string().trim().min(1, 'Describe what you need from this supplier.').max(1000),
    // Optional provenance only — never required, never trusted to assert
    // the trip belongs to the requester (the controller re-checks that).
    tripId: z.string().regex(objectIdPattern, 'Invalid trip id').optional(),
    destinationSlug: z.string().trim().max(160).optional().default(''),
  })
  .strict()
  .refine((v) => v.startDate <= v.endDate, { message: 'startDate cannot be after endDate.', path: ['endDate'] })
  .refine((v) => (v.preferredContactMethod === 'email') || v.customerPhone.length > 0, {
    message: 'A phone number is required for this contact method.',
    path: ['customerPhone'],
  });

export const listMySupplierEnquiriesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const supplierEnquiryIdParamSchema = z.object({
  id: z.string().regex(objectIdPattern, 'Invalid supplier enquiry id'),
});

export const cancelSupplierEnquirySchema = z.object({
  reason: z.string().trim().max(500).optional().default(''),
}).strict();

export const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;

// --- Admin ---

export const listAdminSupplierEnquiriesQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(SUPPLIER_ENQUIRY_STATUS_IDS).optional(),
  supplierId: z.string().regex(objectIdPattern).optional(),
  dateFrom: z.string().refine(isIsoDate, { message: 'dateFrom must be YYYY-MM-DD.' }).optional(),
  dateTo: z.string().refine(isIsoDate, { message: 'dateTo must be YYYY-MM-DD.' }).optional(),
  sort: z.enum(['newest', 'oldest', 'startDate']).optional().default('newest'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

// A status change always requires a customer-visible message, mirroring
// BookingRequest's updateBookingRequestStatusSchema. There is no
// confirmation payload to validate here at all — see the model's comment.
export const updateSupplierEnquiryStatusSchema = z.object({
  status: z.enum(SUPPLIER_ENQUIRY_STATUS_IDS),
  message: z.string().trim().min(1, 'A customer-visible message is required.').max(500),
}).strict();

export const addSupplierEnquiryNoteSchema = z.object({
  note: z.string().trim().min(1, 'A note cannot be empty.').max(2000),
}).strict();
