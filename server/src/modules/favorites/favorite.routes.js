import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { destinationSlugParamSchema } from './favorite.validation.js';
import { listFavorites, addFavorite, removeFavorite } from './favorite.controller.js';

export const favoriteRouter = Router();

favoriteRouter.use(authenticate);

favoriteRouter.get('/', listFavorites);
favoriteRouter.post('/:destinationSlug', doubleCsrfProtection, validate(destinationSlugParamSchema, 'params'), addFavorite);
favoriteRouter.delete('/:destinationSlug', doubleCsrfProtection, validate(destinationSlugParamSchema, 'params'), removeFavorite);
