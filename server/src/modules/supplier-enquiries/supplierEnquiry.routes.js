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

export const supplierEnquiryRouter = Router();

// No guest enquiries — matches every other authenticated-only customer
// resource here (Trip, BookingRequest, Favorite).
supplierEnquiryRouter.use(authenticate);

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
