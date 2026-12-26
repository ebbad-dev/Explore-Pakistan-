import { AuditLog } from './auditLog.model.js';

// Fields that must never land in an audit record, even if a caller passed them in metadata by mistake
const FORBIDDEN_METADATA_KEYS = new Set([
  'password', 'passwordHash', 'currentPassword', 'newPassword', 'confirmPassword', 'confirmNewPassword',
  'sessionId', 'csrfToken', 'token', 'verificationTokenHash', 'passwordResetTokenHash',
]);

function sanitizeMetadata(metadata = {}) {
  const clean = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (FORBIDDEN_METADATA_KEYS.has(key)) continue;
    clean[key] = value;
  }
  return clean;
}

// Called only after the mutation it describes has actually committed
export async function recordAuditLog(req, { action, resourceType, resourceId = null, summary, metadata = {} }) {
  try {
    await AuditLog.create({
      actorUserId: req.user._id,
      action,
      resourceType,
      resourceId,
      summary,
      metadata: sanitizeMetadata(metadata),
    });
  } catch (err) {
    console.error('[audit log] failed to record entry', { action, resourceType, resourceId }, err);
  }
}
