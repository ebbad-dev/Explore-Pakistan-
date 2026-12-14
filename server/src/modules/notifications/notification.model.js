import mongoose from 'mongoose';

const { Schema } = mongoose;

// Booking-specific at first (brief §16), but the shape is generic enough
// to cover a future notification type without a schema change — `type` is
// a plain validated string, not a hardcoded assumption that every
// notification is about a booking. Phase 9H adds the two review-
// moderation-outcome types on top, reusing this exact model/service/API —
// no second notification system.
export const NOTIFICATION_TYPE_IDS = [
  'booking.received', 'booking.under_review', 'booking.operator_contacted',
  'booking.awaiting_customer', 'booking.confirmed', 'booking.declined', 'booking.cancelled',
  'review.published', 'review.rejected',
  // Phase 12 — supplier enquiries. Deliberately no 'confirmed' type here,
  // matching supplierEnquiry.model.js having no 'confirmed' status at all.
  'enquiry.received', 'enquiry.acknowledged', 'enquiry.supplier_contacted', 'enquiry.closed', 'enquiry.cancelled',
  // Phase 13 — membership/payments.
  'membership.activated', 'membership.refunded',
];

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPE_IDS, required: true },
    title: { type: String, required: true, maxlength: 200 },
    message: { type: String, required: true, maxlength: 1000 },
    resourceType: { type: String, required: true },
    resourceId: { type: Schema.Types.ObjectId, default: null },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });

export const Notification = mongoose.model('Notification', notificationSchema);
