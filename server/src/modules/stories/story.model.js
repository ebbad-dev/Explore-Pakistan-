import mongoose from 'mongoose';

const { Schema } = mongoose;

// Mirrors src/data/stories.js's STORY_CATEGORIES — kept as a plain validated string
export const STORY_CATEGORY_IDS = ['heritage', 'food', 'festivals', 'road-trips', 'nature', 'hidden-gems', 'responsible', 'photography'];

// A story's body has always been a sequence of labelled sections — not a single free-text field
const sectionSchema = new Schema(
  {
    heading: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, required: true, maxlength: 4000 },
  },
  { _id: false },
);

const storySchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 160 },
    category: { type: String, required: true, enum: STORY_CATEGORY_IDS },
    destinationSlugs: { type: [String], default: [] },
    dek: { type: String, default: '', maxlength: 400 },
    sections: { type: [sectionSchema], default: [], validate: (v) => v.length <= 40 },
    pullQuote: { type: String, default: '', maxlength: 400 },
    // The existing content has never had a stored cover image
    coverImage: {
      url: { type: String, default: null },
      alt: { type: String, default: '' },
    },
    // Editorial content, not a user journal — there is no author concept in the source data
    authorName: { type: String, default: 'Explore Pakistan Editorial', trim: true, maxlength: 120 },
    featured: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: true },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

storySchema.index({ category: 1 });
storySchema.index({ isPublished: 1, featured: 1 });
storySchema.index({ title: 'text', dek: 'text' });

export const Story = mongoose.model('Story', storySchema);
