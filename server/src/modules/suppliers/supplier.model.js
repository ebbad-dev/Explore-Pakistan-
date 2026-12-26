import mongoose from 'mongoose';

const { Schema } = mongoose;

export const BUSINESS_TYPE_IDS = [
  'tour_operator',
  'accommodation',
  'restaurant',
  'travel_agency',
  'transport',
  'local_guide',
  'other',
];

// Business identity confidence — how strongly the business's own existence and details are corroborated by evidence.
export const IDENTITY_STATUS_IDS = [
  'not_independently_verified', // default: a lead, nothing more
  'single_source_only',
  'ambiguous_identity',
  'partially_corroborated',
  'strongly_corroborated',
];

// Independent of identity confidence.
export const GOVERNMENT_REGISTRATION_STATUS_IDS = [
  'not_checked',
  'not_independently_verified',
  'government_record_confirmed_current',
  'government_record_expired',
  'government_record_found_current_status_unknown',
  'government_source_inaccessible',
  'government_record_not_found_in_accessible_register',
  'licence_identifier_discrepancy', // e.g. Phase 10J's SUP-005 — two sources disagree on the number itself
];

// Deliberately NOT inferred from PATO membership, identity confidence, or anything else
export const LICENCE_STATUS_IDS = ['not_checked', 'not_independently_verified', 'current', 'expired'];

// A lead is a lead until a real agreement exists.
export const PARTNERSHIP_STATUS_IDS = ['no_agreement', 'in_discussion', 'partnered'];

export const PUBLICATION_ELIGIBILITY_IDS = ['not_eligible', 'internal_review', 'eligible_for_publication'];
export const MODERATION_STATE_IDS = ['draft', 'under_review', 'approved', 'rejected'];

const contactMethodsSchema = new Schema(
  {
    phone: { type: [String], default: [] },
    whatsapp: { type: [String], default: [] },
    email: { type: [String], default: [] },
  },
  { _id: false },
);

const socialProfileSchema = new Schema(
  {
    platform: { type: String, trim: true, required: true, maxlength: 50 },
    handleOrUrl: { type: String, trim: true, required: true, maxlength: 500 },
    // Mirrors Phase 10J Pass 2.2/3's hard-won lesson: a handle merely seen linked somewhere is NOT the same as an opened
    independentlyVerified: { type: Boolean, default: false },
  },
  { _id: false },
);

// A licence NUMBER is a claim, not a fact — and different sources can disagree about what the number even is.
const licenceIdentifierSchema = new Schema(
  {
    value: { type: String, trim: true, required: true, maxlength: 100 },
    sourceLabel: { type: String, trim: true, required: true, maxlength: 200 },
    evidenceRef: { type: Schema.Types.ObjectId, ref: 'SourceEvidence', default: null },
  },
  { _id: false },
);

const supplierSchema = new Schema(
  {
    canonicalName: { type: String, required: true, trim: true, maxlength: 200 },
    // Free text, never auto-populated from a source's own prose — see Phase 10J Pass 2.2 §2
    alternativeNames: { type: [String], default: [] },

    businessType: { type: String, enum: BUSINESS_TYPE_IDS, required: true },

    location: {
      province: { type: String, trim: true, default: '' },
      district: { type: String, trim: true, default: '' },
      locality: { type: String, trim: true, default: '' },
      destinationSlug: { type: String, trim: true, default: '' }, // optional link to Destination.slug; not a hard ref — see note below
    },

    publicContactMethods: { type: contactMethodsSchema, default: () => ({}) },
    officialWebsite: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
      match: [/^(|https?:\/\/\S+)$/, 'officialWebsite must be empty or a well-formed http(s) URL.'],
    },
    publicSocialProfiles: { type: [socialProfileSchema], default: [] },

    evidenceRefs: { type: [{ type: Schema.Types.ObjectId, ref: 'SourceEvidence' }], default: [] },

    identityStatus: { type: String, enum: IDENTITY_STATUS_IDS, default: 'not_independently_verified' },
    governmentRegistrationStatus: { type: String, enum: GOVERNMENT_REGISTRATION_STATUS_IDS, default: 'not_checked' },
    licenceStatus: { type: String, enum: LICENCE_STATUS_IDS, default: 'not_checked' },
    licenceIdentifiers: { type: [licenceIdentifierSchema], default: [] },

    partnershipStatus: { type: String, enum: PARTNERSHIP_STATUS_IDS, default: 'no_agreement' },

    publicationEligibility: { type: String, enum: PUBLICATION_ELIGIBILITY_IDS, default: 'not_eligible' },
    moderationState: { type: String, enum: MODERATION_STATE_IDS, default: 'draft' },

    // The actual public-visibility switch.
    isPublished: { type: Boolean, default: false },

    // Admin-eyes-only — never returned by any endpoint a non-admin can reach, and never merged into a public-facing read path.
    internalNotes: { type: String, trim: true, maxlength: 4000, default: '' },
  },
  { timestamps: true },
);

supplierSchema.index({ canonicalName: 1 });
supplierSchema.index({ businessType: 1 });
supplierSchema.index({ identityStatus: 1 });
supplierSchema.index({ governmentRegistrationStatus: 1 });
supplierSchema.index({ partnershipStatus: 1 });
supplierSchema.index({ isPublished: 1 });
supplierSchema.index({ 'location.destinationSlug': 1 });

// The one rule this schema enforces structurally, matching brief §13's "no automatic promotion between these states" and
supplierSchema.pre('validate', function enforceModerationGate() {
  if (this.isPublished && this.moderationState !== 'approved') {
    throw new Error('A supplier can only be published once moderationState is "approved".');
  }
});

export const Supplier = mongoose.model('Supplier', supplierSchema);
