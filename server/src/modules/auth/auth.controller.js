import argon2 from 'argon2';
import { User } from '../users/user.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { generateToken, hashToken } from '../../utils/tokens.js';
import { emailService, getEmailProvider } from '../../services/email/index.js';
import { env } from '../../config/env.js';

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // short-lived, per brief §12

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

async function issueVerificationEmail(user) {
  const verificationToken = generateToken();
  user.verificationTokenHash = hashToken(verificationToken);
  user.verificationTokenExpiresAt = new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS);
  await user.save();

  const verifyUrl = `${env.appPublicUrl}/verify-email?token=${verificationToken}`;
  await emailService.sendVerificationEmail({ to: user.email, name: user.name, verifyUrl });
}

export const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body; // no role/accountStatus accepted — not in registerSchema at all

  if (getEmailProvider().name === 'unavailable') throw new ApiError(503, 'Account email delivery is temporarily unavailable. Please try again later.');
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  let user;
  try {
    user = await User.create({ name, email, passwordHash });
  } catch (err) {
    // The schema's unique index is the real guarantee against duplicates;
    // this catches the race between a check and an insert that validation
    // alone can't close.
    if (err?.code === 11000) throw new ApiError(409, 'An account with this email already exists.');
    throw err;
  }

  try { await issueVerificationEmail(user); } catch {
    console.error('[email] Registration verification delivery failed.');
    return ok(res, { id: user._id, name: user.name, email: user.email }, 'Account created, but verification email could not be sent. Request a new verification link.', 201);
  }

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
  req.session.issuedAt = Date.now(); // compared against passwordChangedAt by authenticate()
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

export const verifyEmail = asyncHandler(async (req, res) => {
  const { token } = req.body;
  const tokenHash = hashToken(token);

  const user = await User.findOne({ verificationTokenHash: tokenHash }).select('+verificationTokenHash +verificationTokenExpiresAt');
  // Same message for "no such token" and "expired token" — and once used,
  // the hash is cleared below, so a replayed token also lands here as
  // "no such token". None of these distinguish *why* it failed.
  const invalidToken = () => new ApiError(400, 'This verification link is invalid or has expired.');

  if (!user) throw invalidToken();
  if (!user.verificationTokenExpiresAt || user.verificationTokenExpiresAt.getTime() < Date.now()) throw invalidToken();

  user.emailVerified = true;
  user.verificationTokenHash = null;
  user.verificationTokenExpiresAt = null;
  await user.save();

  ok(res, { email: user.email }, 'Email verified. You can now sign in.');
});

export const resendVerification = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const genericResponse = () => ok(res, {}, "If that account needs verification, we've sent a new link.");

  const user = await User.findOne({ email });
  // Identical response whether the account doesn't exist or is already
  // verified — resend is a state-changing action gated only by whether it
  // actually does anything, not by what the client gets told.
  if (!user || user.emailVerified) return genericResponse();

  try { await issueVerificationEmail(user); } catch { console.error('[email] Verification delivery failed.'); }
  genericResponse();
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const genericResponse = () => ok(res, {}, "If an account exists for that email, we've sent a reset link.");

  const user = await User.findOne({ email });
  if (!user) return genericResponse(); // never reveals whether the email is registered

  const resetToken = generateToken();
  user.passwordResetTokenHash = hashToken(resetToken);
  user.passwordResetTokenExpiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS);
  await user.save();

  const resetUrl = `${env.appPublicUrl}/reset-password?token=${resetToken}`;
  try { await emailService.sendPasswordResetEmail({ to: user.email, name: user.name, resetUrl }); }
  catch { console.error('[email] Password reset delivery failed.'); }

  genericResponse();
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const tokenHash = hashToken(token);

  const user = await User.findOne({ passwordResetTokenHash: tokenHash }).select('+passwordResetTokenHash +passwordResetTokenExpiresAt');
  const invalidToken = () => new ApiError(400, 'This reset link is invalid or has expired.');

  if (!user) throw invalidToken();
  if (!user.passwordResetTokenExpiresAt || user.passwordResetTokenExpiresAt.getTime() < Date.now()) throw invalidToken();

  user.passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  user.passwordResetTokenHash = null;
  user.passwordResetTokenExpiresAt = null;
  user.passwordChangedAt = new Date(); // invalidates every session issued before this moment, everywhere
  await user.save();

  ok(res, { email: user.email }, 'Password reset. You can now sign in with your new password.');
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.user._id).select('+passwordHash');
  const currentOk = await argon2.verify(user.passwordHash, currentPassword);
  if (!currentOk) throw new ApiError(401, 'Current password is incorrect.');

  user.passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
  user.passwordChangedAt = new Date();
  await user.save();

  // Invalidates every *other* session (passwordChangedAt check in
  // authenticate()), but this request's own session is the one making the
  // change — refresh its issuedAt so the user isn't logged out of the
  // session they're actively using.
  req.session.issuedAt = Date.now();
  await saveSession(req);

  ok(res, {}, 'Password changed.');
});
