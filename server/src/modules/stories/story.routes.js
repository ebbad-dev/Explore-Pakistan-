import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { listStoriesQuerySchema, storySlugParamSchema } from './story.validation.js';
import { listStories, getStoryBySlug } from './story.controller.js';

// Public, read-only — mirrors destination.routes.js/package.routes.js: only
// ever returns published stories (enforced in the controller itself, not
// just by convention).
export const storyRouter = Router();

storyRouter.get('/', validate(listStoriesQuerySchema, 'query'), listStories);
storyRouter.get('/:slug', validate(storySlugParamSchema, 'params'), getStoryBySlug);
