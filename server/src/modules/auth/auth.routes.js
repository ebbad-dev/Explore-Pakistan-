import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { validate } from '../../middleware/validate.js';
import { doubleCsrfProtection, generateCsrfToken } from '../../middleware/csrf.js';
import { authenticate } from '../../middleware/auth.js';
import { accountAddress, clientAddress } from '../../middleware/clientAddress.js';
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

// Skipped under the test suite — the functional auth tests legitimately make more requests per IP than any real client
const skipInTests = () => env.nodeEnv === 'test';

// Tighter than the general /api limiter — these are the routes brute-forcing actually targets.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  // Only failed attempts count toward the 20, so guessing passwords is still throttled while many people signing in
  skipSuccessfulRequests: true,
  keyGenerator: accountAddress,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { success: false, message: 'Too many attempts. Try again later.', errors: [] },
});

// Stricter still, and one instance *per* email-sending route — these send an email
const emailLimiterOptions = {
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { success: false, message: 'Too many attempts. Try again later.', errors: [] },
};
// Five an hour to one address, and a wider cap so one place can't send mail to many addresses.
const perAccount = { ...emailLimiterOptions, keyGenerator: accountAddress };
const perPlace = { ...emailLimiterOptions, limit: 40, keyGenerator: clientAddress };
const resendVerificationLimiter = [rateLimit(perPlace), rateLimit(perAccount)];
const forgotPasswordLimiter = [rateLimit(perPlace), rateLimit(perAccount)];

// The frontend calls this once to obtain a CSRF token before any state-changing auth request.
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
