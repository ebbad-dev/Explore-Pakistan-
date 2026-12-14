import { User } from '../users/user.model.js';
import { Destination } from '../destinations/destination.model.js';
import { Package } from '../packages/package.model.js';
import { Story } from '../stories/story.model.js';
import { BookingRequest, BOOKING_STATUS_IDS } from '../booking-requests/bookingRequest.model.js';
import { SupplierEnquiry, SUPPLIER_ENQUIRY_STATUS_IDS } from '../supplier-enquiries/supplierEnquiry.model.js';
import { Review, REVIEW_STATUS_IDS } from '../reviews/review.model.js';
import { Membership, MEMBERSHIP_STATUS_IDS } from '../memberships/membership.model.js';
import { Payment } from '../memberships/payment.model.js';
import { AuditLog } from './auditLog.model.js';
import { ok } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../middleware/errorHandler.js';

// Every number here is a real aggregate/count query against the actual
// collections — nothing is hardcoded and nothing is derived from frontend
// localStorage, per the brief's explicit requirement. Booking-request
// counts (Phase 8) are real per-status counts from the BookingRequest
// collection, not a fabricated booking/reservation statistic — this is
// exactly the genuine inquiry data the brief distinguishes from the kind
// of invented booking numbers Phase 7 was told never to add.
export const getDashboard = asyncHandler(async (req, res) => {
  const [
    totalUsers, activeUsers, suspendedUsers,
    totalDestinations, publishedDestinations,
    totalPackages, publishedPackages,
    totalStories, publishedStories,
    bookingStatusCounts, recentBookingRequests,
    supplierEnquiryStatusCounts, recentSupplierEnquiries,
    reviewStatusCounts,
    membershipStatusCounts,
    completedPaymentsTotal,
    recentActivity,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ accountStatus: 'active' }),
    User.countDocuments({ accountStatus: 'suspended' }),
    Destination.countDocuments({}),
    Destination.countDocuments({ isPublished: true }),
    Package.countDocuments({}),
    Package.countDocuments({ isPublished: true }),
    Story.countDocuments({}),
    Story.countDocuments({ isPublished: true }),
    BookingRequest.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    BookingRequest.find({}).sort({ createdAt: -1 }).limit(5).select('requestNumber packageSnapshot.title status createdAt').lean(),
    SupplierEnquiry.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    SupplierEnquiry.find({}).sort({ createdAt: -1 }).limit(5).select('enquiryNumber supplierSnapshot.canonicalName status createdAt').lean(),
    // One aggregation across the whole Review collection rather than three
    // separate countDocuments calls (plus a fourth for the total) — same
    // single-pass-per-status-group pattern as bookingStatusCounts above.
    // Only a status + a count ever comes back; no review content or user
    // information is read here at all.
    Review.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Membership.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Payment.aggregate([{ $match: { status: 'completed' } }, { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    AuditLog.find({}).sort({ createdAt: -1 }).limit(10).populate('actorUserId', 'name email').lean(),
  ]);

  const bookingCountsByStatus = Object.fromEntries(BOOKING_STATUS_IDS.map((s) => [s, 0]));
  let totalBookingRequests = 0;
  for (const { _id: statusId, count } of bookingStatusCounts) {
    bookingCountsByStatus[statusId] = count;
    totalBookingRequests += count;
  }

  // The Review schema's `status` enum only ever allows these three values
  // (server/src/modules/reviews/review.model.js), so totalReviews here is
  // always exactly the sum of the three — never a fourth, independently
  // queried number that could drift out of sync with them.
  const supplierEnquiryCountsByStatus = Object.fromEntries(SUPPLIER_ENQUIRY_STATUS_IDS.map((s) => [s, 0]));
  let totalSupplierEnquiries = 0;
  for (const { _id: statusId, count } of supplierEnquiryStatusCounts) {
    supplierEnquiryCountsByStatus[statusId] = count;
    totalSupplierEnquiries += count;
  }

  const reviewCountsByStatus = Object.fromEntries(REVIEW_STATUS_IDS.map((s) => [s, 0]));
  let totalReviews = 0;
  for (const { _id: statusId, count } of reviewStatusCounts) {
    reviewCountsByStatus[statusId] = count;
    totalReviews += count;
  }

  const membershipCountsByStatus = Object.fromEntries(MEMBERSHIP_STATUS_IDS.map((s) => [s, 0]));
  let totalMemberships = 0;
  for (const { _id: statusId, count } of membershipStatusCounts) {
    membershipCountsByStatus[statusId] = count;
    totalMemberships += count;
  }

  ok(res, {
    users: { total: totalUsers, active: activeUsers, suspended: suspendedUsers },
    destinations: { total: totalDestinations, published: publishedDestinations, unpublished: totalDestinations - publishedDestinations },
    packages: { total: totalPackages, published: publishedPackages, unpublished: totalPackages - publishedPackages },
    stories: { total: totalStories, published: publishedStories, unpublished: totalStories - publishedStories },
    bookingRequests: {
      total: totalBookingRequests,
      pending: bookingCountsByStatus.pending,
      underReview: bookingCountsByStatus.under_review,
      operatorContacted: bookingCountsByStatus.operator_contacted,
      awaitingCustomer: bookingCountsByStatus.awaiting_customer,
      confirmed: bookingCountsByStatus.confirmed,
      declined: bookingCountsByStatus.declined,
      cancelled: bookingCountsByStatus.cancelled,
      recent: recentBookingRequests.map((r) => ({
        id: r._id, requestNumber: r.requestNumber, packageTitle: r.packageSnapshot.title, status: r.status, createdAt: r.createdAt,
      })),
    },
    supplierEnquiries: {
      total: totalSupplierEnquiries,
      pending: supplierEnquiryCountsByStatus.pending,
      acknowledged: supplierEnquiryCountsByStatus.acknowledged,
      supplierContacted: supplierEnquiryCountsByStatus.supplier_contacted,
      closed: supplierEnquiryCountsByStatus.closed,
      cancelled: supplierEnquiryCountsByStatus.cancelled,
      recent: recentSupplierEnquiries.map((r) => ({
        id: r._id, enquiryNumber: r.enquiryNumber, supplierName: r.supplierSnapshot.canonicalName, status: r.status, createdAt: r.createdAt,
      })),
    },
    reviews: {
      total: totalReviews,
      pending: reviewCountsByStatus.pending,
      published: reviewCountsByStatus.published,
      rejected: reviewCountsByStatus.rejected,
    },
    memberships: {
      total: totalMemberships,
      active: membershipCountsByStatus.active,
      expired: membershipCountsByStatus.expired,
      cancelled: membershipCountsByStatus.cancelled,
      completedPaymentsTotal: completedPaymentsTotal[0]?.total || 0,
      completedPaymentsCount: completedPaymentsTotal[0]?.count || 0,
    },
    recentActivity: recentActivity.map((entry) => ({
      id: entry._id,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      summary: entry.summary,
      actor: entry.actorUserId ? { id: entry.actorUserId._id, name: entry.actorUserId.name, email: entry.actorUserId.email } : null,
      createdAt: entry.createdAt,
    })),
  });
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, resourceType, action } = req.query;
  const filter = {};
  if (resourceType) filter.resourceType = resourceType;
  if (action) filter.action = action;

  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('actorUserId', 'name email').lean(),
    AuditLog.countDocuments(filter),
  ]);

  ok(res, {
    items: items.map((entry) => ({
      id: entry._id,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      summary: entry.summary,
      metadata: entry.metadata,
      actor: entry.actorUserId ? { id: entry.actorUserId._id, name: entry.actorUserId.name, email: entry.actorUserId.email } : null,
      createdAt: entry.createdAt,
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});
