import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { validate } from '../../middleware/validate.js';
import { doubleCsrfProtection, generateCsrfToken } from '../../middleware/csrf.js';
import { authenticate } from '../../middleware/auth.js';
import { ok } from '../../utils/apiResponse.js';
import { registerSchema, loginSchema, verifyEmailSchema, resendVerificationSchema } from './auth.validation.js';
import { register, login, logout, me, verifyEmail, resendVerification } from './auth.controller.js';

export const authRouter = Router();

// Tighter than the general /api limiter (300/15min) — these are the routes
// brute-forcing actually targets.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Try again later.', errors: [] },
});

// Stricter still — this one sends an email, so it's also an email-bombing
// vector against a victim's inbox, not just a brute-force target.
const resendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Try again later.', errors: [] },
});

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

authRouter.post('/register', authLimiter, doubleCsrfProtection, validate(registerSchema, 'body'), register);
authRouter.post('/login', authLimiter, doubleCsrfProtection, validate(loginSchema, 'body'), login);
authRouter.post('/logout', doubleCsrfProtection, logout);
authRouter.get('/me', authenticate, me);

authRouter.post('/verify-email', authLimiter, doubleCsrfProtection, validate(verifyEmailSchema, 'body'), verifyEmail);
authRouter.post('/resend-verification', resendLimiter, doubleCsrfProtection, validate(resendVerificationSchema, 'body'), resendVerification);
