import { z } from 'zod';
import { ROLE_IDS, ACCOUNT_STATUS_IDS } from './user.model.js';

// .strict() on both levels: an unknown key (role, email, accountStatus,
// passwordHash, ...) makes the whole request a 400, rather than silently
// dropping it — a client trying to inject a protected field should see a
// clear rejection, not a response that quietly ignored half its body.
const profileUpdateSchema = z
  .object({
    phone: z.string().trim().max(30).optional(),
    homeCity: z.string().trim().max(100).optional(),
    interests: z.array(z.string().trim().max(50)).max(20).optional(),
    pace: z.string().trim().max(50).optional(),
  })
  .strict();

export const updateMeSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your name (at least 2 characters).').max(100).optional(),
    profile: profileUpdateSchema.optional(),
  })
  .strict();

// Admin-only user listing (GET /api/v1/users, GET /api/v1/admin/users) —
// pagination mirrors the existing destinations/packages list endpoints.
export const listUsersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(ROLE_IDS).optional(),
  accountStatus: z.enum(ACCOUNT_STATUS_IDS).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const objectIdPattern = /^[0-9a-fA-F]{24}$/;
export const userIdParamSchema = z.object({
  id: z.string().regex(objectIdPattern, 'Invalid user id'),
});

// Deliberately the only field this schema accepts: no role, no name, no
// email — this endpoint exists to suspend/reactivate a traveler account,
// nothing else. See user.controller.js's updateUserStatus for the actor/
// target restrictions this alone cannot enforce.
export const updateUserStatusSchema = z.object({
  accountStatus: z.enum(ACCOUNT_STATUS_IDS),
}).strict();
