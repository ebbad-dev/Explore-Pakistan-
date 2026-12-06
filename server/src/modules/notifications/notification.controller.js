import { Notification } from './notification.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';

// Every query/mutation below is scoped to {userId: req.user._id} at the
// database level — the same pattern Trip/Favorite/BookingRequest already
// use — so there is no path by which one user could ever read or mark
// read another user's notification.

export const listNotifications = asyncHandler(async (req, res) => {
  const { unreadOnly, page, limit } = req.query;
  const filter = { userId: req.user._id };
  if (unreadOnly === 'true') filter.readAt = null;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId: req.user._id, readAt: null }),
  ]);

  ok(res, { items, unreadCount, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const doc = await Notification.findOne({ _id: req.params.id, userId: req.user._id });
  if (!doc) throw new ApiError(404, 'Notification not found.');

  if (!doc.readAt) {
    doc.readAt = new Date();
    await doc.save();
  }
  ok(res, doc.toObject(), 'Notification marked read.');
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, readAt: null }, { $set: { readAt: new Date() } });
  ok(res, {}, 'All notifications marked read.');
});
