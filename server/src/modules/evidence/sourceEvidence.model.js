import mongoose from 'mongoose';

const { Schema } = mongoose;

// Mirrors docs/research/PHASE_10J/source_register.csv's source_category
// column — the same vocabulary this project's own Phase 10J research used,
// so a future import of that research keeps its original classification
// rather than being forced into a different one invented for this schema.
export const SOURCE_TYPE_IDS = [
  'official_business_website',
  'recognized_association', // e.g. PATO — a trade association, not a government body
  'government_register',
  'third_party_directory', // e.g. Asaan Safar — may *claim* to be government-sourced, but is not itself one
  'social_media_profile',
  'booking_platform',
  'other',
];

// What a source's own access attempt actually found — deliberately
// distinct from anything about the business itself. "inaccessible" or
// "empty_result" here must never be read as "the business is unlicensed"
// by any code that consumes this field; see supplier.model.js's own
// government-registration-status enum, which is kept independent for
// exactly this reason.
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

// Only meaningful for a source that itself makes a currency-of-licence
// claim (a government_register, or a third_party_directory claiming to
// mirror one) — left 'not_applicable' for a source that was never in a
// position to say anything about current validity at all, such as a plain
// official_business_website or social_media_profile.
export const CURRENT_STATUS_IDS = ['current', 'expired', 'unknown', 'not_applicable'];

const sourceEvidenceSchema = new Schema(
  {
    sourceType: { type: String, enum: SOURCE_TYPE_IDS, required: true },
    sourceName: { type: String, required: true, trim: true, maxlength: 200 },

    // Required and URL-shaped — this project's binding rule throughout
    // Phase 10J was "never register a source that was never opened," which
    // starts with never accepting a source record that isn't a real,
    // well-formed address someone could open themselves.
    sourceUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
      match: [/^https?:\/\/\S+$/, 'sourceUrl must be a well-formed http(s) URL.'],
    },

    sourceOwner: { type: String, trim: true, maxlength: 300, default: '' },
    observationDate: { type: Date, required: true },

    // Free-text labels of what this ONE source actually supports, e.g.
    // ['identity', 'contact', 'licence-number'] — intentionally not an
    // enum: the set of attributes a source can speak to is open-ended and
    // research-specific, unlike the fixed, closed enums above. This is
    // also the field that stops a SourceEvidence record from silently
    // being read as "proof of every attribute of the business" (brief
    // §11A.A) — a consumer must check this list field-by-field.
    dataFieldsSupported: { type: [String], default: [] },

    accessibilityStatus: { type: String, enum: ACCESSIBILITY_STATUS_IDS, required: true },
    verificationMethod: { type: String, enum: VERIFICATION_METHOD_IDS, required: true },
    currentStatus: { type: String, enum: CURRENT_STATUS_IDS, default: 'not_applicable' },

    evidenceNotes: { type: String, trim: true, maxlength: 4000, default: '' },
  },
  { timestamps: true },
);

// Supports "avoid duplicate evidence records where possible" (brief
// §11A.A) — a controller can query by sourceUrl before creating a new
// record and reuse/re-date an existing one instead, the same pattern
// Phase 10J's own source_register.csv used ("reuse existing sources where
// appropriate"). Not a uniqueness constraint: the same URL legitimately
// gets a new record each time it's reinspected on a different date, and
// nothing here should silently overwrite a past observation.
sourceEvidenceSchema.index({ sourceUrl: 1 });
sourceEvidenceSchema.index({ sourceType: 1 });
sourceEvidenceSchema.index({ observationDate: -1 });

export const SourceEvidence = mongoose.model('SourceEvidence', sourceEvidenceSchema);
