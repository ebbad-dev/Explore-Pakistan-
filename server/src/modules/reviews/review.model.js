import mongoose from 'mongoose';

const { Schema } = mongoose;

export const REVIEW_STATUS_IDS = ['pending', 'published', 'rejected'];

// Set only when an administrator has actually acted on the review (approved
// or rejected it) — never implied by the review merely existing or being
// viewed, mirroring BookingRequest.confirmation's "only set on a genuine
// action" pattern. Unlike BookingRequest.adminNotes, `reason` here is meant
// to be readable by the review's own author once a review API exists (Phase
// 9C+) — this is not a private internal-notes feature, and none is being
// added in this milestone.
const moderationSchema = new Schema(
  {
    moderatedByAdminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    moderatedAt: { type: Date, required: true },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { _id: false },
);

const reviewSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    // Deliberately *not* paired with a denormalized `destinationSlug`, unlike
    // Favorite. Inspected destination.controller.js's ADMIN_FIELDS allowlist
    // first: `slug` is editable via PATCH /admin/destinations/:id, so a
    // destination's slug is not immutable — a denormalized copy here could
    // silently go stale with no code path that would ever notice or fix it.
    // No API exists yet in this milestone to demonstrate an actual need for
    // a slug shortcut; the normalized reference is resolved through
    // `destinationId` whenever a slug is needed later.
    destinationId: { type: Schema.Types.ObjectId, ref: 'Destination', required: true },

    // A rating alone is a complete, valid review — title/body are optional
    // so a user is never forced to write text just to rate.
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: { validator: Number.isInteger, message: 'rating must be a whole number from 1 through 5.' },
    },
    title: { type: String, trim: true, maxlength: 120, default: '' },
    body: { type: String, trim: true, maxlength: 2000, default: '' },

    status: { type: String, enum: REVIEW_STATUS_IDS, default: 'pending' },
    moderation: { type: moderationSchema, default: null },
  },
  { timestamps: true },
);

// The real duplicate-prevention mechanism (one review per user per
// destination) — a database-level unique index, not just an application
// check, mirroring Favorite's {userId, destinationId} index exactly. No
// review API exists yet to catch the resulting E11000 race; that handling
// belongs to the controller built in a later milestone.
reviewSchema.index({ userId: 1, destinationId: 1 }, { unique: true });
// The public destination-review list query (brief §5).
reviewSchema.index({ destinationId: 1, status: 1, createdAt: -1 });
// The admin moderation-queue query (brief §5).
reviewSchema.index({ status: 1, createdAt: -1 });

// A rejected review must carry genuine moderation metadata — it cannot
// exist having been rejected by no one, at no time. `moderation`'s own
// subdocument schema (moderatedByAdminId/moderatedAt required) already
// rejects an incomplete moderation object on its own; this hook only adds
// the one thing that schema can't express by itself: that `moderation`
// must be present at all once status is 'rejected'. A 'pending' or
// 'published' review is never required to carry one, so ordinary creates/
// updates that don't touch moderation are never obstructed by this check.
// Mongoose 9: pre hooks no longer take a next() callback — throwing
// synchronously is how a hook now rejects validation.
reviewSchema.pre('validate', function enforceModerationForRejected() {
  if (this.status === 'rejected' && !this.moderation) {
    throw new Error('A rejected review must include moderation metadata (moderatedByAdminId and moderatedAt).');
  }
});

export const Review = mongoose.model('Review', reviewSchema);
