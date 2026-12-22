import { User } from './user.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';
import { escapeRegex } from '../../utils/escapeRegex.js';

// Fields stripped by hand from every .lean() user query below — same set
// User's toJSON/toObject transform (stripPrivateFields) already removes
// from a hydrated document, kept in sync with it deliberately rather than
// importing a shared list, since this file already duplicated the
// equivalent list before this phase (see the untouched listUsers below).
function sanitizeUser({ passwordHash, verificationTokenHash, verificationTokenExpiresAt, passwordResetTokenHash, passwordResetTokenExpiresAt, passwordChangedAt, __v, ...rest }) {
  return rest;
}

export const getMe = asyncHandler(async (req, res) => {
  ok(res, req.user.toJSON());
});

export const updateMe = asyncHandler(async (req, res) => {
  const { name, profile } = req.body;

  // Built field-by-field from the already-validated, allowlisted body —
  // never `$set: req.body` — so there is no path from client input to a
  // protected field (role, accountStatus, passwordHash, email, tokens),
  // even if the Zod schema were ever loosened by mistake.
  const update = {};
  if (name !== undefined) update.name = name;
  if (profile !== undefined) {
    for (const [key, value] of Object.entries(profile)) {
      if (value !== undefined) update[`profile.${key}`] = value;
    }
  }

  const updated = await User.findByIdAndUpdate(req.user._id, { $set: update }, { returnDocument: 'after', runValidators: true });
  ok(res, updated.toJSON(), 'Profile updated.');
});

// Admin-only. Exercises authorize('admin') against a real route rather
// than only the middleware's own unit tests. toJSON()'s transform already
// strips passwordHash/tokens from every item, same as any other response.
export const listUsers = asyncHandler(async (req, res) => {
  const { q, role, accountStatus, page, limit } = req.query;

  const filter = {};
  if (role) filter.role = role;
  if (accountStatus) filter.accountStatus = accountStatus;
  if (q) {
    const pattern = escapeRegex(q);
    filter.$or = [{ name: { $regex: pattern, $options: 'i' } }, { email: { $regex: pattern, $options: 'i' } }];
  }

  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);

  // .lean() bypasses the schema's toJSON transform, so strip the same
  // fields by hand here.
  ok(res, { items: items.map(sanitizeUser), pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

// Admin-only account detail view (GET /api/v1/admin/users/:id).
export const getUser = asyncHandler(async (req, res) => {
  const doc = await User.findById(req.params.id).lean();
  if (!doc) throw new ApiError(404, 'User not found.');
  ok(res, sanitizeUser(doc));
});

// Admin-only account suspend/reactivate (PATCH /api/v1/admin/users/:id/status).
// Every restriction below is enforced here, server-side — the brief is
// explicit that none of this may ever be left to the frontend:
//   - an administrator can never change their own account's status
//     (accidental self-suspension) through this endpoint;
//   - an administrator can never suspend (or otherwise touch) another
//     administrator's status through ordinary traveler-management
//     actions — only a traveler account may be targeted here;
//   - the request body can never carry a role change: updateUserStatusSchema
//     (.strict()) only ever accepts `accountStatus`, so there is no field
//     an attacker could add to also grant/alter a role through this path;
//   - the responsible administrator is recorded on every change.
export const updateUserStatus = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target) throw new ApiError(404, 'User not found.');

  if (String(target._id) === String(req.user._id)) {
    throw new ApiError(400, 'You cannot change your own account status.');
  }
  if (target.role === 'admin') {
    throw new ApiError(403, 'Administrator accounts cannot be suspended or reactivated through this action.');
  }

  const { accountStatus } = req.body;
  const changed = target.accountStatus !== accountStatus;
  target.accountStatus = accountStatus;
  await target.save();

  if (changed) {
    await recordAuditLog(req, {
      action: accountStatus === 'suspended' ? 'user.suspend' : 'user.reactivate',
      resourceType: 'User',
      resourceId: target._id,
      summary: `${accountStatus === 'suspended' ? 'Suspended' : 'Reactivated'} account "${target.email}".`,
    });
  }

  ok(res, target.toJSON(), 'Account status updated.');
});
