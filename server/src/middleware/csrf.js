import { doubleCsrf } from 'csrf-csrf';
import { env } from '../config/env.js';

// Session-bound double-submit cookie CSRF protection: the token is tied to the current session id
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
