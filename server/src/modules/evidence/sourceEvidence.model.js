import mongoose from 'mongoose';

const { Schema } = mongoose;

// Mirrors docs/research/PHASE_10J/source_register.csv's source_category column
export const SOURCE_TYPE_IDS = [
  'official_business_website',
  'recognized_association', // e.g. PATO — a trade association, not a government body
  'government_register',
  'third_party_directory', // e.g. Asaan Safar — may *claim* to be government-sourced, but is not itself one
  'social_media_profile',
  'booking_platform',
  'other',
];

// What a source's own access attempt actually found — deliberately distinct from anything about the business itself.
export const ACCESSIBILITY_STATUS_IDS = [
  'accessible',
  'inaccessible', // e.g. HTTP 5xx / timeout
  'blocked', // e.g. a bot-check wall, not bypassed
  'dns_not_resolving',
  'empty_result', // loaded fine; the directory/search itself returned nothing
  'not_checked',
];

export const VERIFICATION_METHOD_IDS = [
  'direct_page_inspection', // someone actually opened the exact URL and read it
  'third_party_claim', // e.g. a directory's own claim to source from a register, not independently confirmed
  'self_reported', // the business's own unverified claim about itself
  'other',
];

// Only meaningful for a source that itself makes a currency-of-licence claim
export const CURRENT_STATUS_IDS = ['current', 'expired', 'unknown', 'not_applicable'];

const sourceEvidenceSchema = new Schema(
  {
    sourceType: { type: String, enum: SOURCE_TYPE_IDS, required: true },
    sourceName: { type: String, required: true, trim: true, maxlength: 200 },

    // Required and URL-shaped — this project's binding rule throughout Phase 10J was "never register a source that was never
    sourceUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
      match: [/^https?:\/\/\S+$/, 'sourceUrl must be a well-formed http(s) URL.'],
    },

    sourceOwner: { type: String, trim: true, maxlength: 300, default: '' },
    observationDate: { type: Date, required: true },

    // Free-text labels of what this ONE source actually supports, e.g. ['identity', 'contact', 'licence-number']
    dataFieldsSupported: { type: [String], default: [] },

    accessibilityStatus: { type: String, enum: ACCESSIBILITY_STATUS_IDS, required: true },
    verificationMethod: { type: String, enum: VERIFICATION_METHOD_IDS, required: true },
    currentStatus: { type: String, enum: CURRENT_STATUS_IDS, default: 'not_applicable' },

    evidenceNotes: { type: String, trim: true, maxlength: 4000, default: '' },
  },
  { timestamps: true },
);

// Supports "avoid duplicate evidence records where possible"
sourceEvidenceSchema.index({ sourceUrl: 1 });
sourceEvidenceSchema.index({ sourceType: 1 });
sourceEvidenceSchema.index({ observationDate: -1 });

export const SourceEvidence = mongoose.model('SourceEvidence', sourceEvidenceSchema);
