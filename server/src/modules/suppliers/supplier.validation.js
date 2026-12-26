import { z } from 'zod';
import {
  BUSINESS_TYPE_IDS, IDENTITY_STATUS_IDS, GOVERNMENT_REGISTRATION_STATUS_IDS,
  LICENCE_STATUS_IDS, PARTNERSHIP_STATUS_IDS, PUBLICATION_ELIGIBILITY_IDS, MODERATION_STATE_IDS,
} from './supplier.model.js';
import { createSourceEvidenceSchema } from '../evidence/sourceEvidence.validation.js';

const objectIdPattern = /^[0-9a-fA-F]{24}$/;
const objectId = z.string().regex(objectIdPattern, 'Invalid id');

const contactMethodsInputSchema = z.object({
  phone: z.array(z.string().trim().max(40)).max(10).optional(),
  whatsapp: z.array(z.string().trim().max(40)).max(10).optional(),
  email: z.array(z.string().trim().max(200)).max(10).optional(),
}).strict();

const locationInputSchema = z.object({
  province: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  locality: z.string().trim().max(200).optional(),
  destinationSlug: z.string().trim().max(160).optional(),
}).strict();

const socialProfileInputSchema = z.object({
  platform: z.string().trim().min(1).max(50),
  handleOrUrl: z.string().trim().min(1).max(500),
  // Deliberately NOT accepted on create/update of the parent supplier
}).strict();

const licenceIdentifierInputSchema = z.object({
  value: z.string().trim().min(1).max(100),
  sourceLabel: z.string().trim().min(1).max(200),
  evidenceRef: objectId.nullable().optional(),
}).strict();

// `.strict` throughout, matching package.validation.js's own convention
const supplierFields = {
  canonicalName: z.string().trim().min(1, 'Canonical name is required.').max(200).optional(),
  alternativeNames: z.array(z.string().trim().max(200)).max(20).optional(),
  businessType: z.enum(BUSINESS_TYPE_IDS).optional(),
  location: locationInputSchema.optional(),
  publicContactMethods: contactMethodsInputSchema.optional(),
  officialWebsite: z.string().trim().max(2000).regex(/^(|https?:\/\/\S+)$/, 'officialWebsite must be empty or a well-formed http(s) URL.').optional(),
  publicSocialProfiles: z.array(socialProfileInputSchema).max(20).optional(),
  identityStatus: z.enum(IDENTITY_STATUS_IDS).optional(),
  governmentRegistrationStatus: z.enum(GOVERNMENT_REGISTRATION_STATUS_IDS).optional(),
  licenceStatus: z.enum(LICENCE_STATUS_IDS).optional(),
  licenceIdentifiers: z.array(licenceIdentifierInputSchema).max(10).optional(),
  partnershipStatus: z.enum(PARTNERSHIP_STATUS_IDS).optional(),
  publicationEligibility: z.enum(PUBLICATION_ELIGIBILITY_IDS).optional(),
  moderationState: z.enum(MODERATION_STATE_IDS).optional(),
  internalNotes: z.string().trim().max(4000).optional(),
};

export const createSupplierSchema = z.object({
  ...supplierFields,
  canonicalName: z.string().trim().min(1, 'Canonical name is required.').max(200),
  businessType: z.enum(BUSINESS_TYPE_IDS),
}).strict();

export const updateSupplierSchema = z.object(supplierFields).strict();

// A separate, deliberately tiny schema for the one action this project's marketplace-publishing safeguards singles out as
export const publishSupplierSchema = z.object({
  isPublished: z.boolean(),
}).strict();

export const attachEvidenceSchema = z.object({
  // Either reference an existing SourceEvidence...
  evidenceId: objectId.optional(),
  // ...or create a new one in the same call. Exactly one of the two.
  newEvidence: createSourceEvidenceSchema.optional(),
}).strict().refine(
  (v) => Boolean(v.evidenceId) !== Boolean(v.newEvidence),
  { message: 'Provide exactly one of evidenceId or newEvidence.' },
);

export const listPublicSuppliersQuerySchema = z.object({
  businessType: z.enum(BUSINESS_TYPE_IDS).optional(),
  destination: z.string().trim().max(160).optional(), // matched against location.destinationSlug
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const listAdminSuppliersQuerySchema = z.object({
  businessType: z.enum(BUSINESS_TYPE_IDS).optional(),
  identityStatus: z.enum(IDENTITY_STATUS_IDS).optional(),
  governmentRegistrationStatus: z.enum(GOVERNMENT_REGISTRATION_STATUS_IDS).optional(),
  partnershipStatus: z.enum(PARTNERSHIP_STATUS_IDS).optional(),
  isPublished: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(200).optional(), // matched against canonicalName/alternativeNames
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const supplierIdParamSchema = z.object({ id: objectId });
export const supplierEvidenceParamSchema = z.object({ id: objectId, evidenceId: objectId });
