import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { listPublicSuppliersQuerySchema, supplierIdParamSchema } from './supplier.validation.js';
import { listPublicSuppliers, getPublicSupplier } from './supplier.controller.js';

// Public, read-only, unauthenticated — mirrors package.routes.js/ destination.routes.js's own shape.
export const supplierRouter = Router();

supplierRouter.get('/', validate(listPublicSuppliersQuerySchema, 'query'), listPublicSuppliers);
supplierRouter.get('/:id', validate(supplierIdParamSchema, 'params'), getPublicSupplier);
