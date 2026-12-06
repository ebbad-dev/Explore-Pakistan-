import { z } from 'zod';

export const listNotificationsQuerySchema = z.object({
  unreadOnly: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const objectIdPattern = /^[0-9a-fA-F]{24}$/;
export const notificationIdParamSchema = z.object({
  id: z.string().regex(objectIdPattern, 'Invalid notification id'),
});
