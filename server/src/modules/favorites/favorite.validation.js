import { z } from 'zod';

export const destinationSlugParamSchema = z.object({
  destinationSlug: z.string().trim().min(1).max(200),
});
