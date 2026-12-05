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
