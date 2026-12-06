import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { conciergeChatSchema } from './concierge.validation.js';
import { chat } from './concierge.controller.js';

export const conciergeRouter = Router();

// Same skip-under-test convention as auth.routes.js's authLimiter and
// reviews' submission limiter — the throttling itself is proven in
// isolation by this module's own tests, with the skip removed there,
// rather than by the functional endpoint tests sharing one limiter store.
const skipInTests = () => env.nodeEnv === 'test';

// Every concierge call is a paid provider request (brief §11) — a
// conservative per-IP limit, the same express-rate-limit already used
// throughout this app, no new package. Guests are intentionally not
// excluded: this endpoint has no authentication requirement (brief §8),
// so IP is the only identity available to key on.
const conciergeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { success: false, message: 'Too many assistant requests. Try again later.', errors: [] },
});

// No `authenticate` — the existing deterministic concierge is available to
// guests, and this endpoint preserves that. CSRF is still required: this
// is a real paid, session-cookie-driven mutation-shaped request (it calls
// a billed provider), the same reasoning every other state-changing route
// in this app already uses CSRF for, authenticated or not (e.g.
// /auth/login, /auth/register).
conciergeRouter.post('/chat', conciergeLimiter, doubleCsrfProtection, validate(conciergeChatSchema, 'body'), chat);
