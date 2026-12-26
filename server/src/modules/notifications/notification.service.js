import { Notification } from './notification.model.js';

// Mirrors server/src/modules/admin/auditLog.service.js's recordAuditLog exactly: write-and-move-on.
export async function createNotification({ userId, type, title, message, resourceType, resourceId = null }) {
  try {
    await Notification.create({ userId, type, title, message, resourceType, resourceId });
  } catch (err) {
    console.error('[notifications] failed to create notification', err);
  }
}
