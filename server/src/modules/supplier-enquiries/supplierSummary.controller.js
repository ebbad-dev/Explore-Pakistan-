import { SupplierEnquiry } from './supplierEnquiry.model.js';
import { toCustomerSupplierEnquiry } from './supplierEnquiry.dto.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { hidePersonalDetails } from '../../middleware/demoPrivacy.js';
import { buildSupplierEnquirySummary } from '../../services/pdf/summaryContent.js';
import { renderSummaryPdf } from '../../services/pdf/renderSummaryPdf.js';
import { sendPdf } from '../../services/pdf/pdfResponse.js';

async function sendSummary(res, filter, { hidePersonal = false, ...options } = {}) {
  const doc = await SupplierEnquiry.findOne(filter)
    .select('-adminNotes -supplierNotifications -supplierNotificationClaim')
    .lean();
  if (!doc) throw new ApiError(404, 'Supplier enquiry not found.');
  // The customer DTO is the privacy boundary, for staff downloads too.
  const full = toCustomerSupplierEnquiry(doc);
  const dto = hidePersonal ? hidePersonalDetails(full) : full;
  const pdf = await renderSummaryPdf(buildSupplierEnquirySummary(dto, options));
  sendPdf(res, pdf, 'supplier-enquiry', dto.enquiryNumber);
}

// Owner only: someone else's id is indistinguishable from a missing one.
export const downloadMySupplierSummary = asyncHandler((req, res) => (
  sendSummary(res, { _id: req.params.id, userId: req.user._id })
));

// Mounted only behind authorize('admin').
export const downloadAdminSupplierSummary = asyncHandler((req, res) => (
  sendSummary(res, { _id: req.params.id }, { staffCopy: true, hidePersonal: req.hidePersonal })
));
