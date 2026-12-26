import mongoose from 'mongoose';

const { Schema } = mongoose;

// Sanity caps, not product decisions — prevent a single trip document from growing unboundedly
const MAX_DAYS = 60;
const MAX_STOPS_PER_DAY = 20;
const MAX_PACKAGE_LINES = 50;

// day/stop keep their own client-generated `id`
const stopSchema = new Schema(
  {
    id: { type: String, required: true },
    destinationSlug: { type: String, required: true },
    // ObjectId ref for a real relationship, plus a denormalized name snapshot so a stop added before a destination is edited
    destinationId: { type: Schema.Types.ObjectId, ref: 'Destination', required: true },
    destinationName: { type: String, required: true },
    note: { type: String, default: '', trim: true, maxlength: 160 },
  },
  { _id: false },
);

const daySchema = new Schema(
  {
    id: { type: String, required: true },
    notes: { type: String, default: '', maxlength: 2000 },
    stops: { type: [stopSchema], default: [] },
  },
  { _id: false },
);

const costsSchema = new Schema(
  {
    roomRate: { type: Number, default: 0, min: 0 },
    rooms: { type: Number, default: 1, min: 0 },
    foodPerPersonPerDay: { type: Number, default: 0, min: 0 },
    transport: { type: Number, default: 0, min: 0 },
    activities: { type: Number, default: 0, min: 0 },
    other: { type: Number, default: 0, min: 0 },
    contingencyPct: { type: Number, default: 10, min: 0, max: 100 },
  },
  { _id: false },
);

// packageId stays a slug (matches Package.slug / the frontend's getPackage lookup)
const packageLineSchema = new Schema(
  {
    packageId: { type: String, required: true },
    quantity: { type: Number, default: 1, min: 0 },
  },
  { _id: false },
);

export const TRIP_STATUS_IDS = ['active', 'archived'];

const tripSchema = new Schema(
  {
    // Ownership is set exclusively by the controller from the authenticated session — never accepted from a request body.
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 80, default: 'Untitled trip' },
    startCity: { type: String, default: '', maxlength: 100 },
    startDate: { type: String, default: '' }, // 'YYYY-MM-DD' or '' — matches the existing <input type="date"> value
    season: { type: String, default: '', maxlength: 50 },
    groupSize: { type: Number, default: 2, min: 1, max: 50 },
    budgetTarget: { type: Number, default: 0, min: 0 },
    style: { type: String, default: '', maxlength: 50 },
    interests: { type: [String], default: [] },
    notes: { type: String, default: '', maxlength: 2000 },
    days: {
      type: [daySchema],
      default: () => [],
      validate: { validator: (v) => v.length <= MAX_DAYS, message: `A trip can have at most ${MAX_DAYS} days.` },
    },
    costs: { type: costsSchema, default: () => ({}) },
    packages: {
      type: [packageLineSchema],
      default: [],
      validate: { validator: (v) => v.length <= MAX_PACKAGE_LINES, message: `A trip can have at most ${MAX_PACKAGE_LINES} package lines.` },
    },
    // Reserved for future use — the current frontend has no UI for this and DELETE /trips/:id performs a real hard delete
    status: { type: String, enum: TRIP_STATUS_IDS, default: 'active' },
    // Set only by the guest-data import flow, never by the public create/update schemas
    sourceLocalId: { type: String, default: null },
  },
  { timestamps: true },
);

tripSchema.path('days').schema.path('stops').validate(
  (v) => v.length <= MAX_STOPS_PER_DAY,
  `A day can have at most ${MAX_STOPS_PER_DAY} stops.`,
);

tripSchema.index({ userId: 1, updatedAt: -1 }); // GET /trips — the only real list query, newest-edited first
// Idempotent import: a given guest trip can only ever produce one server trip per user.
tripSchema.index(
  { userId: 1, sourceLocalId: 1 },
  { unique: true, partialFilterExpression: { sourceLocalId: { $type: 'string' } } },
);

export const Trip = mongoose.model('Trip', tripSchema);
