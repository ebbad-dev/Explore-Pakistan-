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

// Every concierge call is a paid provider request (brief §11, reaffirmed
// Phase 10G §4) — the same express-rate-limit already used throughout
// this app, no new package. Guests are intentionally not excluded: this
// endpoint has no authentication requirement (brief §8).
//
// Phase 10G: keyed by the real, server-managed session identity
// (`req.session.userId`, set only by a successful login — see
// middleware/session.js/auth.controller.js — never anything a client
// supplies directly) when signed in, falling back to IP for guests. This
// is deliberately not a new `authenticate` requirement — the session
// middleware already runs globally (app.js), so `req.session` exists for
// every request whether or not anyone is signed in; this only ever reads
// it, never requires it. The result is a true per-account limit across a
// signed-in user's devices/networks (fixing the "shared NAT" case the
// brief calls out — an office or campus network sharing one IP no longer
// shares one guest-sized bucket once its users sign in), while guests
// keep exactly the previous per-IP behavior.
const conciergeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: (req) => (req.session?.userId ? `user:${req.session.userId}` : req.ip),
  message: { success: false, message: 'Too many assistant requests. Try again later.', errors: [] },
});

// No `authenticate` — the existing deterministic concierge is available to
// guests, and this endpoint preserves that. CSRF is still required: this
// is a real paid, session-cookie-driven mutation-shaped request (it calls
// a billed provider), the same reasoning every other state-changing route
// in this app already uses CSRF for, authenticated or not (e.g.
// /auth/login, /auth/register).
conciergeRouter.post('/chat', conciergeLimiter, doubleCsrfProtection, validate(conciergeChatSchema, 'body'), chat);
