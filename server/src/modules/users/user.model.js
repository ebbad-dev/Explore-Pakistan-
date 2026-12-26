import mongoose from 'mongoose';

const { Schema } = mongoose;

export const ROLE_IDS = ['traveler', 'admin'];
export const ACCOUNT_STATUS_IDS = ['active', 'suspended'];

// Fields a client must never be able to set directly through a public request body — registration, profile updates, etc.
export const PROTECTED_FIELDS = [
  'role', 'accountStatus', 'passwordHash', 'emailVerified', 'googleSubject',
  'verificationTokenHash', 'verificationTokenExpiresAt',
  'passwordResetTokenHash', 'passwordResetTokenExpiresAt', 'passwordChangedAt',
];

const profileSchema = new Schema(
  {
    phone: { type: String, default: '' },
    homeCity: { type: String, default: '' },
    interests: { type: [String], default: [] },
    pace: { type: String, default: '' },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2 },
    email: {
      type: String,
      required: true,
      unique: true, // creates the real unique index — registration also
      // handles the E11000 race explicitly rather than relying on this alone.
      trim: true,
      lowercase: true,
      set: (v) => String(v).trim().toLowerCase(),
    },
    passwordHash: { type: String, required: true, select: false },
    googleSubject: { type: String, select: false },

    role: { type: String, enum: ROLE_IDS, default: 'traveler' },
    accountStatus: { type: String, enum: ACCOUNT_STATUS_IDS, default: 'active' },

    emailVerified: { type: Boolean, default: false },
    profile: { type: profileSchema, default: () => ({}) },

    verificationTokenHash: { type: String, default: null, select: false },
    verificationTokenExpiresAt: { type: Date, default: null, select: false },
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetTokenExpiresAt: { type: Date, default: null, select: false },

    // Not in the brief's field list verbatim, but required to implement its "invalidate existing sessions where appropriate"
    passwordChangedAt: { type: Date, default: null, select: false },
  },
  {
    timestamps: true,
    toJSON: { transform: stripPrivateFields },
    toObject: { transform: stripPrivateFields },
  },
);

// Belt-and-suspenders: passwordHash/tokens are `select: false` so a plain find/findOne already omits them
function stripPrivateFields(_doc, ret) {
  delete ret.passwordHash;
  delete ret.googleSubject;
  delete ret.verificationTokenHash;
  delete ret.verificationTokenExpiresAt;
  delete ret.passwordResetTokenHash;
  delete ret.passwordResetTokenExpiresAt;
  delete ret.passwordChangedAt;
  delete ret.__v;
  return ret;
}

userSchema.index({ role: 1 });
userSchema.index({ googleSubject: 1 }, { unique: true, sparse: true });

export const User = mongoose.model('User', userSchema);
