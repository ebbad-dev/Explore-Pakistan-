import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { authenticate } from '../../middleware/auth.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import {
  listDestinationReviews, submitReview, listMyReviews, updateReview, deleteReview,
} from './review.controller.js';
import {
  createReviewSchema, updateReviewSchema, reviewIdParamSchema,
  destinationSlugParamSchema, listDestinationReviewsQuerySchema, listMyReviewsQuerySchema,
} from './review.validation.js';

export const reviewRouter = Router();

// Same skip-under-test convention as auth.routes.js's authLimiter — the
// throttling itself is proven in isolation by reviews.api.test.js's
// dedicated rate-limit tests, which build a limiter instance with this
// skip removed, rather than by the functional API tests sharing one
// Express app/limiter store across many cases.
const skipInTests = () => env.nodeEnv === 'test';

// Per-account limit (brief §8's "five review submissions per account per
// hour") — keyed by the authenticated user's id, so it only ever applies
// after `authenticate` has run. One account spamming many destinations
// cannot exceed this regardless of IP.
const accountSubmitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: (req) => req.user._id.toString(),
  message: { success: false, message: 'Too many review submissions. Try again later.', errors: [] },
});

// Broader IP-based abuse protection alongside the per-account limit — a
// looser ceiling that catches one IP cycling through many accounts, not a
// replacement for the account limit above. Keyed by IP (the library's
// default), same trust-proxy configuration app.js already sets.
const ipSubmitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { success: false, message: 'Too many review submissions from this network. Try again later.', errors: [] },
});

// Public listing — no authenticated/optional-auth mechanism exists in this
// codebase today (only `authenticate`, which requires a valid session and
// 401s otherwise). Building one solely to compute a per-item `isOwner`
// boolean would be a real authentication change for a single cosmetic
// field, which the brief explicitly says not to do. Public responses stay
// completely free of any user identifier instead; the frontend phase
// resolves "is this my review" by cross-referencing the authenticated
// GET /reviews/my list, not a flag on the public item.
reviewRouter.get(
  '/destination/:slug',
  validate(destinationSlugParamSchema, 'params'),
  validate(listDestinationReviewsQuerySchema, 'query'),
  listDestinationReviews,
);

reviewRouter.get('/my', authenticate, validate(listMyReviewsQuerySchema, 'query'), listMyReviews);

reviewRouter.post(
  '/',
  authenticate,
  accountSubmitLimiter,
  ipSubmitLimiter,
  doubleCsrfProtection,
  validate(createReviewSchema, 'body'),
  submitReview,
);

reviewRouter.patch(
  '/:id',
  authenticate,
  doubleCsrfProtection,
  validate(reviewIdParamSchema, 'params'),
  validate(updateReviewSchema, 'body'),
  updateReview,
);

reviewRouter.delete(
  '/:id',
  authenticate,
  doubleCsrfProtection,
  validate(reviewIdParamSchema, 'params'),
  deleteReview,
);
