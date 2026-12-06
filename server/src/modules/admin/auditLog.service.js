import { AuditLog } from './auditLog.model.js';

// Fields that must never land in an audit record, even if a caller passed
// them in metadata by mistake — belt-and-suspenders alongside every caller
// already being expected to pass only sanitized, already-chosen fields.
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
// (every caller in this codebase awaits the write first) — an audit log
// never records an action that was merely attempted. A logging failure
// itself must never fail the request it's describing, so this never
// throws; it only logs to the console if something goes wrong.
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
