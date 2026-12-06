import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { createTripSchema, updateTripSchema, listTripsQuerySchema, tripIdParamSchema, importTripsSchema } from './trip.validation.js';
import { listTrips, createTrip, getTrip, updateTrip, deleteTrip, duplicateTrip, importTrips } from './trip.controller.js';

export const tripRouter = Router();

// Every route here is private — a trip belongs to exactly one account,
// and authenticate() runs before anything else on every one of them.
tripRouter.use(authenticate);

tripRouter.get('/', validate(listTripsQuerySchema, 'query'), listTrips);
tripRouter.post('/', doubleCsrfProtection, validate(createTripSchema, 'body'), createTrip);
tripRouter.post('/import', doubleCsrfProtection, validate(importTripsSchema, 'body'), importTrips);
tripRouter.get('/:id', validate(tripIdParamSchema, 'params'), getTrip);
tripRouter.patch('/:id', doubleCsrfProtection, validate(tripIdParamSchema, 'params'), validate(updateTripSchema, 'body'), updateTrip);
tripRouter.delete('/:id', doubleCsrfProtection, validate(tripIdParamSchema, 'params'), deleteTrip);
tripRouter.post('/:id/duplicate', doubleCsrfProtection, validate(tripIdParamSchema, 'params'), duplicateTrip);
