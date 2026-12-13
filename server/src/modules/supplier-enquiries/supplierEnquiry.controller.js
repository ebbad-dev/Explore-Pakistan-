import {
  SupplierEnquiry, CUSTOMER_CANCELLABLE_STATUSES, SUPPLIER_ENQUIRY_STATUS_TRANSITIONS, generateEnquiryNumber,
} from './supplierEnquiry.model.js';
import { Supplier } from '../suppliers/supplier.model.js';
import { Trip } from '../trips/trip.model.js';
import { IDEMPOTENCY_KEY_PATTERN } from './supplierEnquiry.validation.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';
import { createNotification } from '../notifications/notification.service.js';
import { emailService } from '../../services/email/index.js';
import { env } from '../../config/env.js';

// Mirrors bookingRequest.controller.js's safeSendEmail exactly — an email
// failure must never roll back or fail the real state change it describes.
async function safeSendEmail(sendFn) {
  try {
    await sendFn();
  } catch (err) {
    console.error('[supplier-enquiries] failed to send email', err);
  }
}

const STATUS_NOTIFICATION_TYPES = {
  acknowledged: 'enquiry.acknowledged',
  supplier_contacted: 'enquiry.supplier_contacted',
  closed: 'enquiry.closed',
  cancelled: 'enquiry.cancelled',
};
const STATUS_NOTIFICATION_TITLES = {
  acknowledged: 'Enquiry acknowledged',
  supplier_contacted: 'Supplier contacted',
  closed: 'Enquiry closed',
  cancelled: 'Enquiry cancelled',
};

// Never includes adminNotes or supplierNotifications — same private/
// customer-visible split bookingRequest.controller.js enforces once here
// rather than trusting every call site to remember.
function toCustomerView(doc) {
  const obj = doc.toObject();
  delete obj.adminNotes;
  delete obj.supplierNotifications;
  return obj;
}

// Deliberately the same safe shape as supplier.controller.js's
// toPublicSupplier — an enquiry snapshot of a supplier is no less
// sensitive than the public listing it was raised from.
function buildSupplierSnapshot(supplier) {
  return {
    canonicalName: supplier.canonicalName,
    businessType: supplier.businessType,
    location: {
      province: supplier.location?.province || '',
      district: supplier.location?.district || '',
      locality: supplier.location?.locality || '',
      destinationSlug: supplier.location?.destinationSlug || '',
    },
    officialWebsite: supplier.officialWebsite || '',
  };
}

export const createSupplierEnquiry = asyncHandler(async (req, res) => {
  const rawKey = req.headers['idempotency-key'];
  if (rawKey !== undefined && !IDEMPOTENCY_KEY_PATTERN.test(String(rawKey))) {
    throw new ApiError(400, 'Idempotency-Key header must be 1-100 letters, digits, hyphens or underscores.');
  }
  const idempotencyKey = rawKey ? String(rawKey) : null;

  if (idempotencyKey) {
    const existing = await SupplierEnquiry.findOne({ userId: req.user._id, idempotencyKey }).select('-adminNotes -supplierNotifications');
    if (existing) {
      ok(res, toCustomerView(existing), 'Enquiry already received.', 200);
      return;
    }
  }

  const body = req.body;

  // Only a published, approved supplier can be enquired about — the exact
  // same gate as the public GET /api/v1/suppliers endpoint, so this can
  // never be used to probe for or contact a draft/unapproved lead.
  const supplier = await Supplier.findOne({ _id: body.supplierId, isPublished: true });
  if (!supplier) throw new ApiError(404, 'Supplier not found.');

  // A tripId, if given, must genuinely belong to this user — never trusted
  // as asserted, and never used to leak whether some other id exists.
  let tripId = null;
  if (body.tripId) {
    const trip = await Trip.findOne({ _id: body.tripId, userId: req.user._id }).select('_id');
    if (!trip) throw new ApiError(404, 'Trip not found.');
    tripId = trip._id;
  }

  let doc;
  for (let attempt = 0; attempt < 5 && !doc; attempt += 1) {
    try {
      doc = await SupplierEnquiry.create({
        userId: req.user._id,
        enquiryNumber: generateEnquiryNumber(),
        idempotencyKey,
        supplierId: supplier._id,
        supplierSnapshot: buildSupplierSnapshot(supplier),
        sourceContext: { tripId, destinationSlug: body.destinationSlug || '' },
        startDate: body.startDate,
        endDate: body.endDate,
        travelerCount: body.travelerCount,
        flexibleDates: body.flexibleDates,
        customerName: req.user.name,
        customerEmail: req.user.email,
        customerPhone: body.customerPhone,
        preferredContactMethod: body.preferredContactMethod,
        serviceRequirements: body.serviceRequirements,
        statusHistory: [{
          fromStatus: null, toStatus: 'pending', message: 'Enquiry received.',
          actorRole: 'customer', actorUserId: req.user._id,
        }],
      });
    } catch (err) {
      const isCollision = err.code === 11000 && err.keyPattern?.enquiryNumber;
      if (!isCollision) throw err;
    }
  }
  if (!doc) throw new ApiError(500, 'Could not generate a unique enquiry reference. Please try again.');

  await recordAuditLog(req, {
    action: 'supplierEnquiry.create',
    resourceType: 'SupplierEnquiry',
    resourceId: doc._id,
    summary: `Created supplier enquiry ${doc.enquiryNumber} for "${supplier.canonicalName}".`,
  });

  await createNotification({
    userId: req.user._id,
    type: 'enquiry.received',
    title: 'Enquiry received',
    message: `We've received your enquiry for "${supplier.canonicalName}" (reference ${doc.enquiryNumber}). This is not a confirmed booking — we'll pass it along and keep you updated.`,
    resourceType: 'SupplierEnquiry',
    resourceId: doc._id,
  });

  await safeSendEmail(() => emailService.sendSupplierEnquiryReceivedEmail({
    to: req.user.email, name: req.user.name, supplierName: supplier.canonicalName,
    enquiryId: doc.enquiryNumber, statusUrl: `${env.appPublicUrl}/account`,
  }));

  ok(res, toCustomerView(doc), 'Enquiry received.', 201);
});

export const listMySupplierEnquiries = asyncHandler(async (req, res) => {
  const { page, limit } = req.query;
  const filter = { userId: req.user._id };

  const [items, total] = await Promise.all([
    SupplierEnquiry.find(filter).select('-adminNotes -supplierNotifications').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    SupplierEnquiry.countDocuments(filter),
  ]);

  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const getMySupplierEnquiry = asyncHandler(async (req, res) => {
  const doc = await SupplierEnquiry.findOne({ _id: req.params.id, userId: req.user._id }).select('-adminNotes -supplierNotifications');
  // Same cross-user-isolation pattern as Trip/BookingRequest — a 404 either
  // way, never a 403 that would confirm the id exists.
  if (!doc) throw new ApiError(404, 'Supplier enquiry not found.');
  ok(res, doc.toObject());
});

export const cancelMySupplierEnquiry = asyncHandler(async (req, res) => {
  const doc = await SupplierEnquiry.findOne({ _id: req.params.id, userId: req.user._id });
  if (!doc) throw new ApiError(404, 'Supplier enquiry not found.');

  if (!CUSTOMER_CANCELLABLE_STATUSES.includes(doc.status)) {
    throw new ApiError(409, `An enquiry in status "${doc.status}" cannot be cancelled here.`);
  }

  const fromStatus = doc.status;
  doc.status = 'cancelled';
  doc.statusHistory.push({
    fromStatus, toStatus: 'cancelled',
    message: req.body.reason || 'Cancelled by customer.',
    actorRole: 'customer', actorUserId: req.user._id,
  });
  await doc.save();

  await recordAuditLog(req, {
    action: 'supplierEnquiry.cancel',
    resourceType: 'SupplierEnquiry',
    resourceId: doc._id,
    summary: `Customer cancelled supplier enquiry ${doc.enquiryNumber}.`,
  });

  await createNotification({
    userId: req.user._id,
    type: 'enquiry.cancelled',
    title: STATUS_NOTIFICATION_TITLES.cancelled,
    message: `Your enquiry for "${doc.supplierSnapshot.canonicalName}" (reference ${doc.enquiryNumber}) has been cancelled.`,
    resourceType: 'SupplierEnquiry',
    resourceId: doc._id,
  });

  await safeSendEmail(() => emailService.sendSupplierEnquiryStatusEmail({
    to: doc.customerEmail, name: doc.customerName, supplierName: doc.supplierSnapshot.canonicalName,
    enquiryId: doc.enquiryNumber, status: 'cancelled', statusUrl: `${env.appPublicUrl}/account`,
  }));

  ok(res, toCustomerView(doc), 'Enquiry cancelled.');
});

// --- Admin (authenticate + authorize('admin'), applied by the router) ---

export const listAdminSupplierEnquiries = asyncHandler(async (req, res) => {
  const { q, status, supplierId, dateFrom, dateTo, sort, page, limit } = req.query;
  const filter = {};
  if (status) filter.status = status;
  if (supplierId) filter.supplierId = supplierId;
  if (dateFrom || dateTo) {
    filter.startDate = {};
    if (dateFrom) filter.startDate.$gte = dateFrom;
    if (dateTo) filter.startDate.$lte = dateTo;
  }
  if (q) {
    filter.$or = [
      { enquiryNumber: { $regex: q, $options: 'i' } },
      { customerName: { $regex: q, $options: 'i' } },
      { customerEmail: { $regex: q, $options: 'i' } },
    ];
  }

  const sortSpec = sort === 'oldest' ? { createdAt: 1 } : sort === 'startDate' ? { startDate: 1 } : { createdAt: -1 };

  const [items, total] = await Promise.all([
    SupplierEnquiry.find(filter).sort(sortSpec).skip((page - 1) * limit).limit(limit).lean(),
    SupplierEnquiry.countDocuments(filter),
  ]);

  ok(res, { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const getAdminSupplierEnquiry = asyncHandler(async (req, res) => {
  const doc = await SupplierEnquiry.findById(req.params.id).lean();
  if (!doc) throw new ApiError(404, 'Supplier enquiry not found.');
  ok(res, doc);
});

export const updateSupplierEnquiryStatus = asyncHandler(async (req, res) => {
  const doc = await SupplierEnquiry.findById(req.params.id);
  if (!doc) throw new ApiError(404, 'Supplier enquiry not found.');

  const { status: toStatus, message } = req.body;
  const fromStatus = doc.status;

  const allowedNextStatuses = SUPPLIER_ENQUIRY_STATUS_TRANSITIONS[fromStatus] || [];
  if (!allowedNextStatuses.includes(toStatus)) {
    throw new ApiError(409, `Cannot move an enquiry from "${fromStatus}" to "${toStatus}".`);
  }

  doc.status = toStatus;
  doc.statusHistory.push({ fromStatus, toStatus, message, actorRole: 'admin', actorUserId: req.user._id });
  await doc.save();

  const action = toStatus === 'closed' ? 'supplierEnquiry.close'
    : toStatus === 'cancelled' ? 'supplierEnquiry.admin-cancel'
      : 'supplierEnquiry.status-change';
  await recordAuditLog(req, {
    action,
    resourceType: 'SupplierEnquiry',
    resourceId: doc._id,
    summary: `${doc.enquiryNumber}: ${fromStatus} → ${toStatus}.`,
    metadata: { fromStatus, toStatus },
  });

  await createNotification({
    userId: doc.userId,
    type: STATUS_NOTIFICATION_TYPES[toStatus],
    title: STATUS_NOTIFICATION_TITLES[toStatus],
    message,
    resourceType: 'SupplierEnquiry',
    resourceId: doc._id,
  });

  await safeSendEmail(() => emailService.sendSupplierEnquiryStatusEmail({
    to: doc.customerEmail, name: doc.customerName, supplierName: doc.supplierSnapshot.canonicalName,
    enquiryId: doc.enquiryNumber, status: toStatus, statusUrl: `${env.appPublicUrl}/account`,
  }));

  ok(res, doc.toObject(), 'Status updated.');
});

export const addSupplierEnquiryNote = asyncHandler(async (req, res) => {
  const doc = await SupplierEnquiry.findById(req.params.id);
  if (!doc) throw new ApiError(404, 'Supplier enquiry not found.');

  doc.adminNotes.push({ adminUserId: req.user._id, note: req.body.note });
  await doc.save();

  await recordAuditLog(req, {
    action: 'supplierEnquiry.note-added',
    resourceType: 'SupplierEnquiry',
    resourceId: doc._id,
    summary: `Added an internal note to ${doc.enquiryNumber}.`,
  });

  ok(res, doc.toObject(), 'Note added.', 201);
});

// A deliberate, explicit, admin-only, one-at-a-time action — never fired
// automatically on enquiry creation. Suppliers in this system are sourced
// leads with no login, no opt-in and (for most of them) no independently
// verified contact method; auto-emailing a real business on every
// traveller submission would be a real-world action this project has no
// authorization for. An admin must look at the enquiry, decide it's worth
// contacting the supplier about, and trigger this themselves — exactly
// the same "human decides, system records" posture already used for
// BookingRequest's 'confirmed' transition.
export const notifySupplierForEnquiry = asyncHandler(async (req, res) => {
  const doc = await SupplierEnquiry.findById(req.params.id);
  if (!doc) throw new ApiError(404, 'Supplier enquiry not found.');

  const supplier = await Supplier.findById(doc.supplierId).select('publicContactMethods canonicalName');
  const sourcedEmails = supplier?.publicContactMethods?.email || [];
  if (!sourcedEmails.length) {
    throw new ApiError(409, 'This supplier has no sourced email address on file to notify.');
  }
  const to = sourcedEmails[0];

  await emailService.sendSupplierNotificationEmail({
    to,
    supplierName: doc.supplierSnapshot.canonicalName,
    enquiryId: doc.enquiryNumber,
    startDate: doc.startDate,
    endDate: doc.endDate,
    travelerCount: doc.travelerCount,
    serviceRequirements: doc.serviceRequirements,
    customerContact: doc.preferredContactMethod === 'email' ? doc.customerEmail : (doc.customerPhone || doc.customerEmail),
  });

  doc.supplierNotifications.push({ sentTo: to, sentAt: new Date(), sentByAdminId: req.user._id });
  await doc.save();

  await recordAuditLog(req, {
    action: 'supplierEnquiry.notify-supplier',
    resourceType: 'SupplierEnquiry',
    resourceId: doc._id,
    summary: `${doc.enquiryNumber}: notified supplier at ${to}.`,
  });

  ok(res, doc.toObject(), 'Supplier notified.');
});
