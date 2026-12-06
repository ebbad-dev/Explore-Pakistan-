import { z } from 'zod';

export const listAuditLogsQuerySchema = z.object({
  resourceType: z.string().trim().max(60).optional(),
  action: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const deleteImageQuerySchema = z.object({
  publicId: z.string().trim().min(1).max(300),
});
