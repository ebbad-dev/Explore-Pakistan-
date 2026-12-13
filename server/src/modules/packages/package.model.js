import mongoose from 'mongoose';

const { Schema } = mongoose;

const PRICE_BASIS_IDS = ['per-person', 'per-couple', 'per-vehicle', 'per-group', 'not-stated'];
const PRICE_QUALIFIER_IDS = ['starting-from', 'fixed-published-rate'];
const AVAILABILITY_STATUS_IDS = ['not-verified', 'verified', 'unavailable'];
const MEMBERSHIP_PLAN_IDS = ['explorer', 'plus', 'trailblazer'];

const packageSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    title: { type: String, required: true, trim: true },
    destinationSlugs: { type: [String], validate: (v) => v.length > 0, required: true },

    operator: {
      name: { type: String, required: true },
      sourceUrl: { type: String, required: true, match: /^https:\/\// },
    },
    priceVerifiedAt: { type: Date, required: true },
    priceValidUntil: { type: Date, default: null }, // not tracked in the migrated source data

    priceAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'PKR' },
    priceBasis: { type: String, enum: PRICE_BASIS_IDS, default: 'not-stated' },
    priceQualifier: { type: String, enum: PRICE_QUALIFIER_IDS, default: 'starting-from' },

    durationLabel: { type: String, required: true },
    duration: {
      minDays: { type: Number, required: true, min: 1 },
      maxDays: { type: Number, required: true, min: 1 },
    },
    departureContext: { type: String, default: '' },

    inclusions: { type: [String], default: [] },
    exclusions: { type: [String], default: [] },
    caveats: { type: [String], default: [] },

    membershipEligibility: { type: [{ type: String, enum: MEMBERSHIP_PLAN_IDS }], default: [] },
    availabilityStatus: { type: String, enum: AVAILABILITY_STATUS_IDS, default: 'not-verified' },

    // Never "instant-book" or "confirmed" — see transformation brief §14:
    // no fake supplier availability, no fake payment processing.
    bookingMode: { type: String, enum: ['inquiry-only'], default: 'inquiry-only' },

    isPublished: { type: Boolean, default: true },
  },
  { timestamps: true },
);

packageSchema.index({ destinationSlugs: 1 });
packageSchema.index({ isPublished: 1 });
packageSchema.index({ priceAmount: 1 });

// Mongoose 9: pre hooks no longer take a next() callback — throwing
// synchronously is how a hook now rejects validation.
packageSchema.pre('validate', function enforceDurationOrder() {
  if (this.duration && this.duration.minDays > this.duration.maxDays) {
    throw new Error('duration.minDays cannot exceed maxDays');
  }
});

export const Package = mongoose.model('Package', packageSchema);
export const PACKAGE_ENUMS = { PRICE_BASIS_IDS, PRICE_QUALIFIER_IDS, AVAILABILITY_STATUS_IDS, MEMBERSHIP_PLAN_IDS };
