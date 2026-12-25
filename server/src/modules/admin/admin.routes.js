import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { getDashboard, listAuditLogs } from './admin.controller.js';
import { listAuditLogsQuerySchema } from './admin.validation.js';
import {
  listAdminStories, getAdminStory, createStory, updateStory, deleteStory,
} from '../stories/story.controller.js';
import {
  listAdminStoriesQuerySchema, storyIdParamSchema, createStorySchema, updateStorySchema,
} from '../stories/story.validation.js';
import {
  listAdminDestinations, getAdminDestination, createDestination, updateDestination, deleteDestination,
} from '../destinations/destination.controller.js';
import {
  listAdminDestinationsQuerySchema, destinationIdParamSchema, createDestinationSchema, updateDestinationSchema,
} from '../destinations/destination.validation.js';
import {
  listAdminPackages, getAdminPackage, createPackage, updatePackage, deletePackage,
} from '../packages/package.controller.js';
import {
  listAdminPackagesQuerySchema, packageIdParamSchema, createPackageSchema, updatePackageSchema,
} from '../packages/package.validation.js';
import { listUsers, getUser, updateUserStatus } from '../users/user.controller.js';
import { listUsersQuerySchema, userIdParamSchema, updateUserStatusSchema } from '../users/user.validation.js';
import { uploadMiddleware, uploadImage, deleteImage } from './image.controller.js';
import { deleteImageQuerySchema } from './admin.validation.js';
import {
  listAdminBookingRequests, getAdminBookingRequest, updateBookingRequestStatus, addBookingRequestNote,
} from '../booking-requests/bookingRequest.controller.js';
import {
  listAdminBookingRequestsQuerySchema, bookingRequestIdParamSchema, updateBookingRequestStatusSchema, addBookingRequestNoteSchema,
} from '../booking-requests/bookingRequest.validation.js';
import {
  listAdminReviews, getAdminReview, updateReviewModerationStatus, deleteAdminReview,
} from '../reviews/review.controller.js';
import {
  listAdminReviewsQuerySchema, reviewIdParamSchema, updateReviewModerationStatusSchema,
} from '../reviews/review.validation.js';
import {
  listAdminSuppliers, getAdminSupplier, createSupplier, updateSupplier, publishSupplier,
  attachSupplierEvidence, detachSupplierEvidence,
} from '../suppliers/supplier.controller.js';
import {
  listAdminSuppliersQuerySchema, supplierIdParamSchema, supplierEvidenceParamSchema,
  createSupplierSchema, updateSupplierSchema, publishSupplierSchema, attachEvidenceSchema,
} from '../suppliers/supplier.validation.js';
import {
  listAdminSupplierEnquiries, getAdminSupplierEnquiry, updateSupplierEnquiryStatus,
  addSupplierEnquiryNote, notifySupplierForEnquiry,
} from '../supplier-enquiries/supplierEnquiry.controller.js';
import {
  listAdminSupplierEnquiriesQuerySchema, supplierEnquiryIdParamSchema,
  updateSupplierEnquiryStatusSchema, addSupplierEnquiryNoteSchema,
} from '../supplier-enquiries/supplierEnquiry.validation.js';
import {
  listAdminMemberships, listAdminPayments, getAdminPayment, recordPaymentRefund,
} from '../memberships/membership.controller.js';
import {
  listAdminMembershipsQuerySchema, listAdminPaymentsQuerySchema, paymentIdParamSchema, refundPaymentSchema,
} from '../memberships/membership.validation.js';
import { exportEnquiriesCsv, noStore } from '../reports/report.controller.js';
import { enquiryReportQuerySchema } from '../reports/report.validation.js';
import { downloadAdminBookingSummary } from '../booking-requests/bookingSummary.controller.js';
import { downloadAdminSupplierSummary } from '../supplier-enquiries/supplierSummary.controller.js';
import { noStore as pdfNoStore } from '../../services/pdf/pdfResponse.js';

// Everything under /api/v1/admin requires a real session AND the admin
// role — authenticate() alone is not enough, matching the brief's explicit
// requirement that frontend route protection is UX only, never the real
// security boundary.
export const adminRouter = Router();

// Ahead of authentication so that 401/403 are uncacheable too.
adminRouter.use(['/booking-requests/:id/summary.pdf', '/supplier-enquiries/:id/summary.pdf'], pdfNoStore);

adminRouter.use(authenticate, authorize('admin'));

adminRouter.get('/booking-requests/:id/summary.pdf', validate(bookingRequestIdParamSchema, 'params'), downloadAdminBookingSummary);
adminRouter.get('/supplier-enquiries/:id/summary.pdf', validate(supplierEnquiryIdParamSchema, 'params'), downloadAdminSupplierSummary);

adminRouter.get('/dashboard', getDashboard);

// Read-only CSV export; inherits the admin role check above.
adminRouter.get('/reports/enquiries.csv', noStore, validate(enquiryReportQuerySchema, 'query'), exportEnquiriesCsv);

adminRouter.get('/destinations', validate(listAdminDestinationsQuerySchema, 'query'), listAdminDestinations);
adminRouter.get('/destinations/:id', validate(destinationIdParamSchema, 'params'), getAdminDestination);
adminRouter.post('/destinations', doubleCsrfProtection, validate(createDestinationSchema, 'body'), createDestination);
adminRouter.patch('/destinations/:id', doubleCsrfProtection, validate(destinationIdParamSchema, 'params'), validate(updateDestinationSchema, 'body'), updateDestination);
adminRouter.delete('/destinations/:id', doubleCsrfProtection, validate(destinationIdParamSchema, 'params'), deleteDestination);

adminRouter.get('/packages', validate(listAdminPackagesQuerySchema, 'query'), listAdminPackages);
adminRouter.get('/packages/:id', validate(packageIdParamSchema, 'params'), getAdminPackage);
adminRouter.post('/packages', doubleCsrfProtection, validate(createPackageSchema, 'body'), createPackage);
adminRouter.patch('/packages/:id', doubleCsrfProtection, validate(packageIdParamSchema, 'params'), validate(updatePackageSchema, 'body'), updatePackage);
adminRouter.delete('/packages/:id', doubleCsrfProtection, validate(packageIdParamSchema, 'params'), deletePackage);

adminRouter.get('/stories', validate(listAdminStoriesQuerySchema, 'query'), listAdminStories);
adminRouter.get('/stories/:id', validate(storyIdParamSchema, 'params'), getAdminStory);
adminRouter.post('/stories', doubleCsrfProtection, validate(createStorySchema, 'body'), createStory);
adminRouter.patch('/stories/:id', doubleCsrfProtection, validate(storyIdParamSchema, 'params'), validate(updateStorySchema, 'body'), updateStory);
adminRouter.delete('/stories/:id', doubleCsrfProtection, validate(storyIdParamSchema, 'params'), deleteStory);

adminRouter.get('/users', validate(listUsersQuerySchema, 'query'), listUsers);
adminRouter.get('/users/:id', validate(userIdParamSchema, 'params'), getUser);
adminRouter.patch('/users/:id/status', doubleCsrfProtection, validate(userIdParamSchema, 'params'), validate(updateUserStatusSchema, 'body'), updateUserStatus);

adminRouter.post('/images', doubleCsrfProtection, uploadMiddleware, uploadImage);
adminRouter.delete('/images', doubleCsrfProtection, validate(deleteImageQuerySchema, 'query'), deleteImage);

adminRouter.get('/booking-requests', validate(listAdminBookingRequestsQuerySchema, 'query'), listAdminBookingRequests);
adminRouter.get('/booking-requests/:id', validate(bookingRequestIdParamSchema, 'params'), getAdminBookingRequest);
adminRouter.patch(
  '/booking-requests/:id/status',
  doubleCsrfProtection,
  validate(bookingRequestIdParamSchema, 'params'),
  validate(updateBookingRequestStatusSchema, 'body'),
  updateBookingRequestStatus,
);
adminRouter.post(
  '/booking-requests/:id/notes',
  doubleCsrfProtection,
  validate(bookingRequestIdParamSchema, 'params'),
  validate(addBookingRequestNoteSchema, 'body'),
  addBookingRequestNote,
);

adminRouter.get('/reviews', validate(listAdminReviewsQuerySchema, 'query'), listAdminReviews);
adminRouter.get('/reviews/:id', validate(reviewIdParamSchema, 'params'), getAdminReview);
adminRouter.patch(
  '/reviews/:id/status',
  doubleCsrfProtection,
  validate(reviewIdParamSchema, 'params'),
  validate(updateReviewModerationStatusSchema, 'body'),
  updateReviewModerationStatus,
);
adminRouter.delete('/reviews/:id', doubleCsrfProtection, validate(reviewIdParamSchema, 'params'), deleteAdminReview);

adminRouter.get('/audit-logs', validate(listAuditLogsQuerySchema, 'query'), listAuditLogs);

// Phase 11A marketplace data foundation — these admin routes return every
// supplier regardless of isPublished, full internalNotes included, so they
// stay admin-only. Phase 12 added a separate, genuinely public read path
// (GET /api/v1/suppliers, outside this router) that only ever returns
// isPublished: true records with a safe, internalNotes-free projection —
// see supplier.controller.js's toPublicSupplier.
adminRouter.get('/suppliers', validate(listAdminSuppliersQuerySchema, 'query'), listAdminSuppliers);
adminRouter.get('/suppliers/:id', validate(supplierIdParamSchema, 'params'), getAdminSupplier);
adminRouter.post('/suppliers', doubleCsrfProtection, validate(createSupplierSchema, 'body'), createSupplier);
adminRouter.patch('/suppliers/:id', doubleCsrfProtection, validate(supplierIdParamSchema, 'params'), validate(updateSupplierSchema, 'body'), updateSupplier);
adminRouter.patch(
  '/suppliers/:id/publish',
  doubleCsrfProtection,
  validate(supplierIdParamSchema, 'params'),
  validate(publishSupplierSchema, 'body'),
  publishSupplier,
);
adminRouter.post(
  '/suppliers/:id/evidence',
  doubleCsrfProtection,
  validate(supplierIdParamSchema, 'params'),
  validate(attachEvidenceSchema, 'body'),
  attachSupplierEvidence,
);
adminRouter.delete(
  '/suppliers/:id/evidence/:evidenceId',
  doubleCsrfProtection,
  validate(supplierEvidenceParamSchema, 'params'),
  detachSupplierEvidence,
);

adminRouter.get('/supplier-enquiries', validate(listAdminSupplierEnquiriesQuerySchema, 'query'), listAdminSupplierEnquiries);
adminRouter.get('/supplier-enquiries/:id', validate(supplierEnquiryIdParamSchema, 'params'), getAdminSupplierEnquiry);
adminRouter.patch(
  '/supplier-enquiries/:id/status',
  doubleCsrfProtection,
  validate(supplierEnquiryIdParamSchema, 'params'),
  validate(updateSupplierEnquiryStatusSchema, 'body'),
  updateSupplierEnquiryStatus,
);
adminRouter.post(
  '/supplier-enquiries/:id/notes',
  doubleCsrfProtection,
  validate(supplierEnquiryIdParamSchema, 'params'),
  validate(addSupplierEnquiryNoteSchema, 'body'),
  addSupplierEnquiryNote,
);
// Deliberate, explicit, one-at-a-time action — see
// supplierEnquiry.controller.js's notifySupplierForEnquiry comment for why
// this is never triggered automatically.
adminRouter.post(
  '/supplier-enquiries/:id/notify-supplier',
  doubleCsrfProtection,
  validate(supplierEnquiryIdParamSchema, 'params'),
  notifySupplierForEnquiry,
);

adminRouter.get('/memberships', validate(listAdminMembershipsQuerySchema, 'query'), listAdminMemberships);
adminRouter.get('/payments', validate(listAdminPaymentsQuerySchema, 'query'), listAdminPayments);
adminRouter.get('/payments/:id', validate(paymentIdParamSchema, 'params'), getAdminPayment);
// Records that a refund was issued elsewhere (the provider's own
// dashboard/support channel) — see membership.controller.js's
// recordPaymentRefund comment for why this never calls a provider refund
// API itself.
adminRouter.post(
  '/payments/:id/refund',
  doubleCsrfProtection,
  validate(paymentIdParamSchema, 'params'),
  validate(refundPaymentSchema, 'body'),
  recordPaymentRefund,
);
