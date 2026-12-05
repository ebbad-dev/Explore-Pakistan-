import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { listPackagesQuerySchema } from './package.validation.js';
import { listPackages, getPackageBySlug } from './package.controller.js';

export const packageRouter = Router();

packageRouter.get('/', validate(listPackagesQuerySchema, 'query'), listPackages);
packageRouter.get('/:slug', getPackageBySlug);
