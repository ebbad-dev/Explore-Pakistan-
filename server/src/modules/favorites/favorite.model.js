import mongoose from 'mongoose';

const { Schema } = mongoose;

const favoriteSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    destinationId: { type: Schema.Types.ObjectId, ref: 'Destination', required: true },
    // Denormalized snapshot — lets GET /favorites return enough to render a card without a second lookup
    destinationSlug: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// The actual duplicate-prevention mechanism — not just an application-level check
favoriteSchema.index({ userId: 1, destinationId: 1 }, { unique: true });
favoriteSchema.index({ userId: 1, createdAt: -1 }); // GET /favorites — newest-saved first

export const Favorite = mongoose.model('Favorite', favoriteSchema);
