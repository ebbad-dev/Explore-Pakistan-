import mongoose from 'mongoose';

const { Schema } = mongoose;

export const ROLE_IDS = ['traveler', 'admin'];
export const ACCOUNT_STATUS_IDS = ['active', 'suspended'];

// Fields a client must never be able to set directly through a public
// request body — registration, profile updates, etc. Controllers build their
// Zod schemas and $set documents from an explicit allowlist, never by
// passing req.body through, but this constant documents the boundary in one
// place and is used by tests that assert against it.
export const PROTECTED_FIELDS = [
  'role', 'accountStatus', 'passwordHash', 'emailVerified',
  'verificationTokenHash', 'verificationTokenExpiresAt',
  'passwordResetTokenHash', 'passwordResetTokenExpiresAt',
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

    role: { type: String, enum: ROLE_IDS, default: 'traveler' },
    accountStatus: { type: String, enum: ACCOUNT_STATUS_IDS, default: 'active' },

    emailVerified: { type: Boolean, default: false },
    profile: { type: profileSchema, default: () => ({}) },

    verificationTokenHash: { type: String, default: null, select: false },
    verificationTokenExpiresAt: { type: Date, default: null, select: false },
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetTokenExpiresAt: { type: Date, default: null, select: false },
  },
  {
    timestamps: true,
    toJSON: { transform: stripPrivateFields },
    toObject: { transform: stripPrivateFields },
  },
);

// Belt-and-suspenders: passwordHash/tokens are `select: false` so a plain
// find()/findOne() already omits them, but this transform guarantees they
// never leak even from a query that explicitly asked for them
// (.select('+passwordHash')), e.g. the login lookup itself.
function stripPrivateFields(_doc, ret) {
  delete ret.passwordHash;
  delete ret.verificationTokenHash;
  delete ret.verificationTokenExpiresAt;
  delete ret.passwordResetTokenHash;
  delete ret.passwordResetTokenExpiresAt;
  delete ret.__v;
  return ret;
}

userSchema.index({ role: 1 });

export const User = mongoose.model('User', userSchema);
