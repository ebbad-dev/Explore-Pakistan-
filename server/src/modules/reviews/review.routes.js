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

import { clientAddress } from '../../middleware/clientAddress.js';

export const reviewRouter = Router();

// Same skip-under-test convention as auth.routes.js's authLimiter
const skipInTests = () => env.nodeEnv === 'test';

// Per-account limit — keyed by the authenticated user's id, so it only ever applies after `authenticate` has run.
const accountSubmitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: (req) => req.user._id.toString(),
  message: { success: false, message: 'Too many review submissions. Try again later.', errors: [] },
});

// Broader IP-based abuse protection alongside the per-account limit
const ipSubmitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  keyGenerator: clientAddress,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { success: false, message: 'Too many review submissions from this network. Try again later.', errors: [] },
});

// Public listing — no authenticated/optional-auth mechanism exists in this codebase today.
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
