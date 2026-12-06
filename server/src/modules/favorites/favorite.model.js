import mongoose from 'mongoose';

const { Schema } = mongoose;

const favoriteSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    destinationId: { type: Schema.Types.ObjectId, ref: 'Destination', required: true },
    // Denormalized snapshot — lets GET /favorites return enough to render a
    // card without a second lookup, and survives a destination being
    // unpublished later (the slug/id favourited doesn't change meaning).
    destinationSlug: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// The actual duplicate-prevention mechanism — not just an application-level
// check, so a race between two concurrent "add favourite" requests for the
// same user+destination can't create two documents (see favorite.controller.js's
// handling of the resulting E11000 error).
favoriteSchema.index({ userId: 1, destinationId: 1 }, { unique: true });
favoriteSchema.index({ userId: 1, createdAt: -1 }); // GET /favorites — newest-saved first

export const Favorite = mongoose.model('Favorite', favoriteSchema);
