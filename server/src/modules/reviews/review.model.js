import mongoose from 'mongoose';

const { Schema } = mongoose;

export const REVIEW_STATUS_IDS = ['pending', 'published', 'rejected'];

// Set only when an administrator has actually acted on the review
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
    // Deliberately *not* paired with a denormalized `destinationSlug`, unlike Favorite.
    destinationId: { type: Schema.Types.ObjectId, ref: 'Destination', required: true },

    // A rating alone is a complete, valid review — title/body are optional so a user is never forced to write text just to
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

// The real duplicate-prevention mechanism — a database-level unique index, not just an application check
reviewSchema.index({ userId: 1, destinationId: 1 }, { unique: true });
// The public destination-review list query (brief §5).
reviewSchema.index({ destinationId: 1, status: 1, createdAt: -1 });
// The admin moderation-queue query (brief §5).
reviewSchema.index({ status: 1, createdAt: -1 });

// A rejected review must carry genuine moderation metadata — it cannot exist having been rejected by no one, at no time.
reviewSchema.pre('validate', function enforceModerationForRejected() {
  if (this.status === 'rejected' && !this.moderation) {
    throw new Error('A rejected review must include moderation metadata (moderatedByAdminId and moderatedAt).');
  }
});

export const Review = mongoose.model('Review', reviewSchema);
