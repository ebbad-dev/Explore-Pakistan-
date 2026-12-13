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

// Business identity confidence — how strongly the business's own existence
// and details are corroborated by evidence. Says nothing about licensing
// or any relationship with Explore Pakistan; see the two enums below.
export const IDENTITY_STATUS_IDS = [
  'not_independently_verified', // default: a lead, nothing more
  'single_source_only',
  'ambiguous_identity',
  'partially_corroborated',
  'strongly_corroborated',
];

// Independent of identity confidence. A business can be strongly identity-
// corroborated and still sit at 'not_checked' here — a PATO listing or a
// live official website is evidence of identity, never of government
// registration (brief §11B: "A public website must not automatically
// become government registration evidence").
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

// Deliberately NOT inferred from PATO membership, identity confidence, or
// anything else — only ever set by an admin who has actually checked.
export const LICENCE_STATUS_IDS = ['not_checked', 'not_independently_verified', 'current', 'expired'];

// A lead is a lead until a real agreement exists. Nothing in this schema
// (or its controller) ever promotes a record into 'partnered' as a side
// effect of any other field changing — see supplier.controller.js.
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
    // Mirrors Phase 10J Pass 2.2/3's hard-won lesson (Trip Tasia, SUP-011):
    // a handle merely seen linked somewhere is NOT the same as an opened,
    // confirmed profile. Default false; only true once an admin has
    // actually opened and confirmed it belongs to this business.
    independentlyVerified: { type: Boolean, default: false },
  },
  { _id: false },
);

// A licence NUMBER is a claim, not a fact — and different sources can
// disagree about what the number even is (Phase 10J's SUP-005: PATO said
// ID-3540, the company's own site and a third-party directory both said
// ID-2540). Each claim is kept as its own entry, tied to the evidence that
// made it, rather than the schema forcing a single "the licence number"
// field that would require silently picking a winner.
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
    // Free text, never auto-populated from a source's own prose — see
    // Phase 10J Pass 2.2 §2, which existed specifically to strip
    // explanatory prose back OUT of a canonical-name-shaped field.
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

    // The actual public-visibility switch. Independent of every status
    // field above it — brief §13's safeguard table is explicit that none
    // of those states auto-promotes into another, and this project's
    // marketplace has no public supplier endpoint yet at all (brief
    // §11B: "Do not expose the new supplier dataset publicly during this
    // milestone"), so this currently has no live effect, but the
    // enforceModerationGate hook below still protects it from being
    // flipped true out of step with moderationState once a public read
    // path does exist.
    isPublished: { type: Boolean, default: false },

    // Admin-eyes-only — never returned by any endpoint a non-admin can
    // reach, and never merged into a public-facing read path.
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

// The one rule this schema enforces structurally, matching brief §13's "no
// automatic promotion between these states" and "approved for publication"
// row: a supplier can only be marked isPublished once an admin has
// actually set moderationState to 'approved'. This does not itself imply
// identity, licence, or partnership verification — those remain separate,
// independently-set fields; it only guards the one field that controls
// real public visibility.
supplierSchema.pre('validate', function enforceModerationGate() {
  if (this.isPublished && this.moderationState !== 'approved') {
    throw new Error('A supplier can only be published once moderationState is "approved".');
  }
});

export const Supplier = mongoose.model('Supplier', supplierSchema);
