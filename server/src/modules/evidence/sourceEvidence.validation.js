import { z } from 'zod';
import {
  SOURCE_TYPE_IDS, ACCESSIBILITY_STATUS_IDS, VERIFICATION_METHOD_IDS, CURRENT_STATUS_IDS,
} from './sourceEvidence.model.js';

// `.strict()` throughout, matching every other admin schema in this
// codebase — an admin cannot slip in a field this schema doesn't name.
export const createSourceEvidenceSchema = z.object({
  sourceType: z.enum(SOURCE_TYPE_IDS),
  sourceName: z.string().trim().min(1, 'Source name is required.').max(200),
  sourceUrl: z.string().trim().regex(/^https?:\/\/\S+$/, 'sourceUrl must be a well-formed http(s) URL.').max(2000),
  sourceOwner: z.string().trim().max(300).optional(),
  observationDate: z.coerce.date(),
  dataFieldsSupported: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  accessibilityStatus: z.enum(ACCESSIBILITY_STATUS_IDS),
  verificationMethod: z.enum(VERIFICATION_METHOD_IDS),
  currentStatus: z.enum(CURRENT_STATUS_IDS).optional(),
  evidenceNotes: z.string().trim().max(4000).optional(),
}).strict();

export const updateSourceEvidenceSchema = createSourceEvidenceSchema.partial();

export const listSourceEvidenceQuerySchema = z.object({
  sourceType: z.enum(SOURCE_TYPE_IDS).optional(),
  q: z.string().trim().max(200).optional(), // matched against sourceName/sourceUrl
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const objectIdPattern = /^[0-9a-fA-F]{24}$/;
export const sourceEvidenceIdParamSchema = z.object({
  id: z.string().regex(objectIdPattern, 'Invalid source evidence id'),
});
