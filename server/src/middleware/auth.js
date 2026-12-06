import { User } from '../modules/users/user.model.js';
import { ApiError, asyncHandler } from './errorHandler.js';

// Reads the server-managed session, loads the authenticated user, and
// rejects anything that isn't a currently-valid session: no session, a
// user that's since been deleted, or an account suspended after the
// session was created. Attaches req.user (never passwordHash/tokens —
// User's toJSON/toObject transform already strips those).
export const authenticate = asyncHandler(async (req, res, next) => {
  const userId = req.session?.userId;
  if (!userId) throw new ApiError(401, 'Authentication required.');

  const user = await User.findById(userId);
  if (!user) throw new ApiError(401, 'Authentication required.');
  if (user.accountStatus === 'suspended') throw new ApiError(403, 'Your account is suspended. Contact support.');

  req.user = user;
  next();
});

// Role check — reusable for any future route (bookings, trips, admin
// dashboard), not just this phase's endpoints. Always run after
// authenticate(); never trusts anything from the request body.
export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Authentication required.'));
    if (!allowedRoles.includes(req.user.role)) return next(new ApiError(403, 'You do not have permission to do that.'));
    next();
  };
}
