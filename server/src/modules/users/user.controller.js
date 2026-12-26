import { User } from './user.model.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../admin/auditLog.service.js';
import { escapeRegex } from '../../utils/escapeRegex.js';

// Fields stripped by hand from every.lean user query below
function sanitizeUser({ passwordHash, verificationTokenHash, verificationTokenExpiresAt, passwordResetTokenHash, passwordResetTokenExpiresAt, passwordChangedAt, __v, ...rest }) {
  return rest;
}

export const getMe = asyncHandler(async (req, res) => {
  ok(res, req.user.toJSON());
});

export const updateMe = asyncHandler(async (req, res) => {
  const { name, profile } = req.body;

  // Built field-by-field from the already-validated, allowlisted body — never `$set: req.body`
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

// Admin-only.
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

  // .lean bypasses the schema's toJSON transform, so strip the same fields by hand here.
  ok(res, { items: items.map(sanitizeUser), pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

// Admin-only account detail view (GET /api/v1/admin/users/:id).
export const getUser = asyncHandler(async (req, res) => {
  const doc = await User.findById(req.params.id).lean();
  if (!doc) throw new ApiError(404, 'User not found.');
  ok(res, sanitizeUser(doc));
});

// Admin-only account suspend/reactivate.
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
