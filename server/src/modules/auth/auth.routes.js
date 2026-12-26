import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { validate } from '../../middleware/validate.js';
import { doubleCsrfProtection, generateCsrfToken } from '../../middleware/csrf.js';
import { authenticate } from '../../middleware/auth.js';
import { ok } from '../../utils/apiResponse.js';
import {
  registerSchema, loginSchema, verifyEmailSchema, resendVerificationSchema,
  forgotPasswordSchema, resetPasswordSchema, changePasswordSchema,
} from './auth.validation.js';
import {
  register, login, logout, me, verifyEmail, resendVerification,
  forgotPassword, resetPassword, changePassword,
} from './auth.controller.js';

import { googleStatus, startGoogle, finishGoogle } from './googleOAuth.controller.js';

export const authRouter = Router();

// Skipped under the test suite — the functional auth tests legitimately
// make more requests per IP than any real client would in 15 minutes/an
// hour, and sharing one Express app (and so one limiter store) across many
// test cases would otherwise throttle unrelated later tests. Rate limiting
// itself has its own dedicated test (auth.rate-limit.test.js) that builds an
// isolated limiter instance with this skip removed.
const skipInTests = () => env.nodeEnv === 'test';

// Tighter than the general /api limiter (300/15min) — these are the routes
// brute-forcing actually targets.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  // Only failed attempts count toward the 20, so guessing passwords is still throttled while many people
  // signing in successfully from one shared address (a class trying the demo account) are not locked out.
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { success: false, message: 'Too many attempts. Try again later.', errors: [] },
});

// Stricter still, and one instance *per* email-sending route — these send an
// email, so they're each an email-bombing vector against a victim's own
// inbox, not just a brute-force target. Separate instances matter: sharing
// one rate limiter across both routes would let a burst of resend-
// verification calls eat into a user's forgot-password quota and vice versa,
// throttling an unrelated action for no reason.
const emailLimiterOptions = {
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { success: false, message: 'Too many attempts. Try again later.', errors: [] },
};
const resendVerificationLimiter = rateLimit(emailLimiterOptions);
const forgotPasswordLimiter = rateLimit(emailLimiterOptions);

// The frontend calls this once to obtain a CSRF token before any
// state-changing auth request. Touching req.session forces express-session
// to actually persist a session and send its cookie now — without this, a
// brand-new visitor has no stable session id yet, and the CSRF token's
// session-binding would mismatch on the very next request. See
// src/middleware/csrf.js for why the binding needs this.
authRouter.get('/csrf-token', (req, res) => {
  req.session.csrfBootstrap = true;
  const csrfToken = generateCsrfToken(req, res);
  ok(res, { csrfToken });
});

authRouter.get('/google/status', googleStatus);
authRouter.get('/google/start', authLimiter, startGoogle);
authRouter.get('/google/callback', authLimiter, finishGoogle);

authRouter.post('/register', authLimiter, doubleCsrfProtection, validate(registerSchema, 'body'), register);
authRouter.post('/login', authLimiter, doubleCsrfProtection, validate(loginSchema, 'body'), login);
authRouter.post('/logout', doubleCsrfProtection, logout);
authRouter.get('/me', authenticate, me);

authRouter.post('/verify-email', authLimiter, doubleCsrfProtection, validate(verifyEmailSchema, 'body'), verifyEmail);
authRouter.post('/resend-verification', resendVerificationLimiter, doubleCsrfProtection, validate(resendVerificationSchema, 'body'), resendVerification);

authRouter.post('/forgot-password', forgotPasswordLimiter, doubleCsrfProtection, validate(forgotPasswordSchema, 'body'), forgotPassword);
authRouter.post('/reset-password', authLimiter, doubleCsrfProtection, validate(resetPasswordSchema, 'body'), resetPassword);
authRouter.patch('/change-password', authLimiter, authenticate, doubleCsrfProtection, validate(changePasswordSchema, 'body'), changePassword);
