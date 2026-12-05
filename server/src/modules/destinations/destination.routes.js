import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { listDestinationsQuerySchema } from './destination.validation.js';
import { listDestinations, getDestinationBySlug, listFeaturedDestinations } from './destination.controller.js';

export const destinationRouter = Router();

destinationRouter.get('/', validate(listDestinationsQuerySchema, 'query'), listDestinations);
destinationRouter.get('/featured', listFeaturedDestinations);
destinationRouter.get('/:slug', getDestinationBySlug);
