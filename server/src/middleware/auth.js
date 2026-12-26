import { User } from '../modules/users/user.model.js';
import { ApiError, asyncHandler } from './errorHandler.js';

// Reads the server-managed session, loads the authenticated user
export const authenticate = asyncHandler(async (req, res, next) => {
  const userId = req.session?.userId;
  if (!userId) throw new ApiError(401, 'Authentication required.');

  const user = await User.findById(userId).select('+passwordChangedAt');
  if (!user) throw new ApiError(401, 'Authentication required.');
  if (user.accountStatus === 'suspended') throw new ApiError(403, 'Your account is suspended. Contact support.');

  // A password change/reset sets passwordChangedAt — any session issued before that point is stale and must not keep
  if (user.passwordChangedAt && req.session.issuedAt && user.passwordChangedAt.getTime() > req.session.issuedAt) {
    throw new ApiError(401, 'Your session has expired. Please sign in again.');
  }

  req.user = user;
  next();
});

// Role check — reusable for any future route, not just this phase's endpoints.
export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Authentication required.'));
    if (!allowedRoles.includes(req.user.role)) return next(new ApiError(403, 'You do not have permission to do that.'));
    next();
  };
}
