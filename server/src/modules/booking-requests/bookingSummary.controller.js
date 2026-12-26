import { BookingRequest } from './bookingRequest.model.js';
import { toCustomerBookingRequest } from './bookingRequest.dto.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { hidePersonalDetails } from '../../middleware/demoPrivacy.js';
import { buildBookingSummary } from '../../services/pdf/summaryContent.js';
import { renderSummaryPdf } from '../../services/pdf/renderSummaryPdf.js';
import { sendPdf } from '../../services/pdf/pdfResponse.js';

async function sendSummary(res, filter, { hidePersonal = false, ...options } = {}) {
  const doc = await BookingRequest.findOne(filter).select('-adminNotes').lean();
  if (!doc) throw new ApiError(404, 'Booking request not found.');
  // The customer DTO is the privacy boundary, for staff downloads too.
  const full = toCustomerBookingRequest(doc);
  const dto = hidePersonal ? hidePersonalDetails(full) : full;
  const pdf = await renderSummaryPdf(buildBookingSummary(dto, options));
  sendPdf(res, pdf, 'booking-inquiry', dto.requestNumber);
}

// Owner only: someone else's id is indistinguishable from a missing one.
export const downloadMyBookingSummary = asyncHandler((req, res) => (
  sendSummary(res, { _id: req.params.id, userId: req.user._id })
));

// Mounted only behind authorize('admin').
export const downloadAdminBookingSummary = asyncHandler((req, res) => (
  sendSummary(res, { _id: req.params.id }, { staffCopy: true, hidePersonal: req.hidePersonal })
));
