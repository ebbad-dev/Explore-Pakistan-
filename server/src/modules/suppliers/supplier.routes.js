import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { listPublicSuppliersQuerySchema, supplierIdParamSchema } from './supplier.validation.js';
import { listPublicSuppliers, getPublicSupplier } from './supplier.controller.js';

// Public, read-only, unauthenticated — mirrors package.routes.js/
// destination.routes.js's own shape. Both handlers filter to
// isPublished: true only; see supplier.controller.js's toPublicSupplier
// and the model's own enforceModerationGate for the safeguards behind it.
export const supplierRouter = Router();

supplierRouter.get('/', validate(listPublicSuppliersQuerySchema, 'query'), listPublicSuppliers);
supplierRouter.get('/:id', validate(supplierIdParamSchema, 'params'), getPublicSupplier);
