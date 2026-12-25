import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import {
  createSupplierEnquiry, listMySupplierEnquiries, getMySupplierEnquiry, cancelMySupplierEnquiry,
} from './supplierEnquiry.controller.js';
import {
  createSupplierEnquirySchema, listMySupplierEnquiriesQuerySchema, supplierEnquiryIdParamSchema, cancelSupplierEnquirySchema,
} from './supplierEnquiry.validation.js';
import { downloadMySupplierSummary } from './supplierSummary.controller.js';
import { noStore } from '../../services/pdf/pdfResponse.js';

export const supplierEnquiryRouter = Router();

// Ahead of authentication so that errors are uncacheable too.
supplierEnquiryRouter.use('/:id/summary.pdf', noStore);

// No guest enquiries — matches every other authenticated-only customer
// resource here (Trip, BookingRequest, Favorite).
supplierEnquiryRouter.use(authenticate);

supplierEnquiryRouter.get('/:id/summary.pdf', validate(supplierEnquiryIdParamSchema, 'params'), downloadMySupplierSummary);

supplierEnquiryRouter.get('/my', validate(listMySupplierEnquiriesQuerySchema, 'query'), listMySupplierEnquiries);
supplierEnquiryRouter.get('/:id', validate(supplierEnquiryIdParamSchema, 'params'), getMySupplierEnquiry);
supplierEnquiryRouter.post('/', doubleCsrfProtection, validate(createSupplierEnquirySchema, 'body'), createSupplierEnquiry);
supplierEnquiryRouter.post(
  '/:id/cancel',
  doubleCsrfProtection,
  validate(supplierEnquiryIdParamSchema, 'params'),
  validate(cancelSupplierEnquirySchema, 'body'),
  cancelMySupplierEnquiry,
);
