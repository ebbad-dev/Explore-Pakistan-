import { z } from 'zod';
import { PAID_MEMBERSHIP_PLAN_IDS } from './membership.model.js';

const objectIdPattern = /^[0-9a-fA-F]{24}$/;
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

// Only Explorer Plus and Trailblazer can ever be checked out — Explorer
// is free and never reaches this schema at all.
export const checkoutSchema = z
  .object({
    planId: z.enum(PAID_MEMBERSHIP_PLAN_IDS),
  })
  .strict();

export const paymentIdParamSchema = z.object({ id: z.string().regex(objectIdPattern, 'Invalid payment id') });

export const listAdminPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  status: z.enum(['pending', 'completed', 'failed', 'cancelled', 'refunded']).optional(),
  provider: z.enum(['payfast', 'safepay', 'mock']).optional(),
  q: z.string().trim().max(200).optional(),
});

export const refundPaymentSchema = z
  .object({
    amount: z.coerce.number().positive().optional(),
    note: z.string().trim().min(1, 'A refund note is required.').max(500),
  })
  .strict();

export const listAdminMembershipsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  status: z.enum(['active', 'expired', 'cancelled']).optional(),
  planId: z.enum(PAID_MEMBERSHIP_PLAN_IDS).optional(),
});
