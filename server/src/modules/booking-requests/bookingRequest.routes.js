import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import {
  createBookingRequest, listMyBookingRequests, getMyBookingRequest, cancelMyBookingRequest,
} from './bookingRequest.controller.js';
import {
  createBookingRequestSchema, listMyBookingRequestsQuerySchema, bookingRequestIdParamSchema, cancelBookingRequestSchema,
} from './bookingRequest.validation.js';

export const bookingRequestRouter = Router();

// Every route requires a real session — no guest booking in this phase
// (brief §2/§14), matching every other authenticated-only resource here.
bookingRequestRouter.use(authenticate);

bookingRequestRouter.get('/my', validate(listMyBookingRequestsQuerySchema, 'query'), listMyBookingRequests);
bookingRequestRouter.get('/:id', validate(bookingRequestIdParamSchema, 'params'), getMyBookingRequest);
bookingRequestRouter.post('/', doubleCsrfProtection, validate(createBookingRequestSchema, 'body'), createBookingRequest);
bookingRequestRouter.post(
  '/:id/cancel',
  doubleCsrfProtection,
  validate(bookingRequestIdParamSchema, 'params'),
  validate(cancelBookingRequestSchema, 'body'),
  cancelMyBookingRequest,
);
