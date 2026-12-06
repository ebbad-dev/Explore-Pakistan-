import { Notification } from './notification.model.js';

// Mirrors server/src/modules/admin/auditLog.service.js's recordAuditLog
// exactly: write-and-move-on. A notification failing to write must never
// roll back or fail the real state change it's describing (brief §16/§17)
// — swallow the error, log it, and let the caller's actual request
// succeed regardless.
export async function createNotification({ userId, type, title, message, resourceType, resourceId = null }) {
  try {
    await Notification.create({ userId, type, title, message, resourceType, resourceId });
  } catch (err) {
    console.error('[notifications] failed to create notification', err);
  }
}
