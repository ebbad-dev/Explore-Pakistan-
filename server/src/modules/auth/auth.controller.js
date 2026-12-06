import argon2 from 'argon2';
import { User } from '../users/user.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { generateToken, hashToken } from '../../utils/tokens.js';
import { emailService } from '../../services/email/index.js';
import { env } from '../../config/env.js';

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((err) => (err ? reject(err) : resolve()));
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => (err ? reject(err) : resolve()));
  });
}

export const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body; // no role/accountStatus accepted — not in registerSchema at all

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const verificationToken = generateToken();
  const verificationTokenHash = hashToken(verificationToken);

  let user;
  try {
    user = await User.create({
      name,
      email,
      passwordHash,
      verificationTokenHash,
      verificationTokenExpiresAt: new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS),
    });
  } catch (err) {
    // The schema's unique index is the real guarantee against duplicates;
    // this catches the race between a check and an insert that validation
    // alone can't close.
    if (err?.code === 11000) throw new ApiError(409, 'An account with this email already exists.');
    throw err;
  }

  const verifyUrl = `${env.appPublicUrl}/verify-email?token=${verificationToken}`;
  await emailService.sendVerificationEmail({ to: user.email, name: user.name, verifyUrl });

  ok(res, { id: user._id, name: user.name, email: user.email }, 'Account created. Check your email to verify your address.', 201);
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+passwordHash');
  // Same generic message whether the account doesn't exist or the password
  // is wrong — only checked *after* a real Argon2 verify below so the two
  // cases also take comparable time, not just read the same string.
  const invalidCredentials = () => new ApiError(401, 'Invalid email or password.');

  if (!user) {
    // Still pay Argon2's cost even for a nonexistent account, so response
    // timing doesn't itself reveal whether the email is registered.
    await argon2.hash(password, { type: argon2.argon2id });
    throw invalidCredentials();
  }

  const passwordOk = await argon2.verify(user.passwordHash, password);
  if (!passwordOk) throw invalidCredentials();

  // Everything past this point only runs once the real password has been
  // confirmed, so these checks can't be used to enumerate accounts without
  // already knowing valid credentials.
  if (user.accountStatus === 'suspended') throw new ApiError(403, 'Your account is suspended. Contact support.');
  if (!user.emailVerified) throw new ApiError(403, 'Please verify your email before signing in.', [{ code: 'email_not_verified' }]);

  await regenerateSession(req); // new session id on every login — prevents session fixation
  req.session.userId = user._id.toString();
  await saveSession(req); // persisted before the response is sent, per brief §9

  ok(res, user.toJSON(), 'Signed in.');
});

export const logout = asyncHandler(async (req, res) => {
  // Idempotent: an already-expired/invalid session (no session.destroy-able
  // state) still results in the same success response and a cleared cookie,
  // never an error — there's nothing unsafe about "logging out" twice.
  if (req.session) await destroySession(req);
  res.clearCookie('ep.sid', { path: '/' });
  ok(res, {}, 'Signed out.');
});

export const me = asyncHandler(async (req, res) => {
  // authenticate() already loaded req.user and rejected anything invalid —
  // this route exists to let the frontend restore auth state after a
  // refresh, nothing more.
  ok(res, req.user.toJSON());
});
