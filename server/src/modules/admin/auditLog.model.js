import mongoose from 'mongoose';

const { Schema } = mongoose;

// An audit log entry is never edited or deleted through the application —
// no controller in this codebase exposes an update/delete on this
// collection (see docs/SECURITY.md) — so there is deliberately no
// `updatedAt` and no route that could change one after it's written.
const auditLogSchema = new Schema(
  {
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, required: true, trim: true, maxlength: 80 },
    resourceType: { type: String, required: true, trim: true, maxlength: 60 },
    resourceId: { type: Schema.Types.ObjectId, default: null },
    summary: { type: String, required: true, maxlength: 500 },
    // Arbitrary, already-sanitized key/value metadata about the change
    // (e.g. which fields changed) — recordAuditLog() (auditLog.service.js)
    // is the only writer and is responsible for never including a secret.
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ resourceType: 1, createdAt: -1 });
auditLogSchema.index({ actorUserId: 1, createdAt: -1 });

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
