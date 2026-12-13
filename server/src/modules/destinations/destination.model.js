import mongoose from 'mongoose';

const { Schema } = mongoose;

// Mirrors the taxonomy enums in src/data/taxonomy.js (frontend). Kept as a
// plain validated string rather than a Mongo ref — these are a small, slow-
// changing taxonomy, not user data; see docs/PROJECT_AUDIT.md §13.
const REGION_IDS = ['gilgit-baltistan', 'khyber-pakhtunkhwa', 'punjab', 'sindh', 'balochistan', 'ajk', 'islamabad'];
const CATEGORY_IDS = ['mountains', 'lakes', 'valleys', 'heritage', 'culture', 'food', 'city', 'trekking', 'desert', 'coast', 'wildlife', 'road-trip', 'day-trip'];
const SEASON_IDS = ['spring', 'summer', 'autumn', 'winter'];
const BUDGET_IDS = ['budget', 'mid', 'premium'];
const STYLE_IDS = ['adventure', 'relaxed', 'cultural', 'scenic', 'road-trip'];
const COMPANION_IDS = ['solo', 'couple', 'family', 'friends'];
const DIFFICULTY_IDS = ['easy', 'moderate', 'challenging'];

const imageSchema = new Schema(
  {
    url: { type: String, required: true },
    alt: { type: String, required: true },
    order: { type: Number, default: 0 },
    // Present once an image is administrator-uploaded via Cloudinary
    // (Phase 16); absent for the existing local WebP set migrated as-is.
    provider: { type: String, enum: ['local', 'cloudinary'], default: 'local' },
    providerPublicId: { type: String, default: null },
    licenseUrl: { type: String, default: null },
    credit: { type: String, default: null },
  },
  { _id: false },
);

const destinationSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    region: { type: String, required: true, enum: REGION_IDS },
    area: { type: String, default: '' },
    coordinates: {
      lat: { type: Number, required: true, min: -90, max: 90 },
      lng: { type: Number, required: true, min: -180, max: 180 },
    },
    categories: { type: [{ type: String, enum: CATEGORY_IDS }], validate: (v) => v.length > 0 },
    bestSeasons: { type: [{ type: String, enum: SEASON_IDS }], default: [] },
    bestMonthsNote: { type: String, default: '' },
    estimatedDuration: {
      minDays: { type: Number, required: true, min: 1 },
      maxDays: { type: Number, required: true, min: 1 },
    },
    budgetTier: { type: String, enum: BUDGET_IDS, default: 'mid' },
    styles: { type: [{ type: String, enum: STYLE_IDS }], default: [] },
    companions: { type: [{ type: String, enum: COMPANION_IDS }], default: [] },
    difficulty: { type: String, enum: DIFFICULTY_IDS, default: 'easy' },
    hiddenGem: { type: Boolean, default: false },
    tagline: { type: String, default: '' },
    description: { type: [String], default: [] }, // overview paragraphs, order preserved
    highlights: { type: [String], default: [] },
    culture: { type: String, default: '' },
    food: { type: String, default: '' },
    practicalInformation: { type: [String], default: [] },
    relatedDestinationSlugs: { type: [String], default: [] },
    images: { type: [imageSchema], default: [] },
    featured: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: true },
  },
  { timestamps: true },
);

destinationSchema.index({ region: 1 });
destinationSchema.index({ categories: 1 });
destinationSchema.index({ featured: 1, isPublished: 1 });
destinationSchema.index({ name: 'text', tagline: 'text', description: 'text' });

// Mongoose 9: pre hooks no longer take a next() callback — throwing
// synchronously is how a hook now rejects validation.
destinationSchema.pre('validate', function enforceDurationOrder() {
  if (this.estimatedDuration && this.estimatedDuration.minDays > this.estimatedDuration.maxDays) {
    throw new Error('estimatedDuration.minDays cannot exceed maxDays');
  }
});

export const Destination = mongoose.model('Destination', destinationSchema);
export const DESTINATION_ENUMS = { REGION_IDS, CATEGORY_IDS, SEASON_IDS, BUDGET_IDS, STYLE_IDS, COMPANION_IDS, DIFFICULTY_IDS };
