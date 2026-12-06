import { doubleCsrf } from 'csrf-csrf';
import { env } from '../config/env.js';

// Session-bound double-submit cookie CSRF protection: the token is tied to
// the current session id (getSessionIdentifier), not just a bare cookie
// pair, so a token issued to one session can't be replayed against another.
// This requires the client to have a *stable* session cookie before the
// CSRF token is requested — the auth router's GET /csrf-token route forces
// that by touching req.session before calling generateCsrfToken (see
// auth.routes.js), otherwise a brand-new visitor's session id would change
// between that request and the next one.
export const { doubleCsrfProtection, generateCsrfToken, invalidCsrfTokenError } = doubleCsrf({
  getSecret: () => env.sessionSecret,
  getSessionIdentifier: (req) => req.sessionID,
  cookieName: env.isProduction ? '__Host-ep.csrf' : 'ep.csrf',
  cookieOptions: {
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/',
  },
});
