import { User } from '../modules/users/user.model.js';
import { DEMO_ACCOUNTS } from '../services/demoAccounts.js';
import { fail } from '../utils/apiResponse.js';

// The public demo accounts are shared by everyone who opens the site, so their writes are limited.
const DEMO_EMAILS = new Set(DEMO_ACCOUNTS.map((a) => a.email.toLowerCase()));
const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// The demo admin can still sign in and out, chat with the concierge and clear its notifications.
const DEMO_ADMIN_ALLOWED = [/^\/api\/v1\/auth\/(?!change-password)/, /^\/api\/v1\/concierge\//, /^\/api\/v1\/notifications\//];
// No demo account may change its password, or the next visitor is locked out.
const DEMO_ACCOUNT_LOCKED = [/^\/api\/v1\/auth\/change-password$/];

export const DEMO_READ_ONLY = 'demo_read_only';

export function isDemoEmail(email) {
  return DEMO_EMAILS.has(String(email || '').toLowerCase());
}

export async function demoGuard(req, res, next) {
  try {
    if (!WRITES.has(req.method) || !req.session?.userId) return next();
    const user = await User.findById(req.session.userId).select('email role').lean();
    if (!user || !isDemoEmail(user.email)) return next();
    const path = req.originalUrl.split('?')[0];
    const locked = DEMO_ACCOUNT_LOCKED.some((r) => r.test(path));
    const adminBlocked = user.role === 'admin' && !DEMO_ADMIN_ALLOWED.some((r) => r.test(path));
    if (!locked && !adminBlocked) return next();
    const message = user.role === 'admin'
      ? 'This is the public demo admin, so changes and deletions are switched off. Nothing is broken: it is a safeguard. A real admin account can edit and delete.'
      : 'The demo account’s password can’t be changed, so it keeps working for everyone. This is a safeguard, not an error.';
    return fail(res, message, 403, [{ code: DEMO_READ_ONLY }]);
  } catch (err) {
    return next(err);
  }
}
