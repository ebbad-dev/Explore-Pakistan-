import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { clientAddress } from '../../middleware/clientAddress.js';
import { validate } from '../../middleware/validate.js';
import { conciergeChatSchema } from './concierge.validation.js';
import { chat } from './concierge.controller.js';

export const conciergeRouter = Router();

// Same skip-under-test convention as auth.routes.js's authLimiter and reviews' submission limiter
const skipInTests = () => env.nodeEnv === 'test';

// Every concierge call is a paid provider request — the same express-rate-limit already used throughout this app
const conciergeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: (req) => (req.session?.userId ? `user:${req.session.userId}` : clientAddress(req)),
  message: { success: false, message: 'Too many assistant requests. Try again later.', errors: [] },
});

// No `authenticate` — the existing deterministic concierge is available to guests, and this endpoint preserves that.
conciergeRouter.post('/chat', conciergeLimiter, doubleCsrfProtection, validate(conciergeChatSchema, 'body'), chat);
