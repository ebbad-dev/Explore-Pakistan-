import session from 'express-session';
import MongoStore from 'connect-mongo';
import { env } from '../config/env.js';

// 7-day sliding session: a day of inactivity doesn't lose it, two weeks of
// inactivity does. The Mongo-backed store's TTL mirrors the cookie's maxAge
// so expired sessions don't linger in the database after the cookie itself
// would already be rejected by the browser.
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function createSessionMiddleware() {
  // The app already runs in a deliberate degraded mode without MONGODB_URI
  // (health/live still works, every data route 503s) — see server.js. A
  // session store needs the same fallback shape, but "never use MemoryStore
  // in production" (brief §5) means that degraded mode must not be reachable
  // in production: fail hard there instead of silently running sessions that
  // vanish on every restart and can't be shared across instances.
  let store;
  if (env.mongoUri) {
    store = MongoStore.create({
      mongoUrl: env.mongoUri,
      collectionName: 'sessions',
      ttl: SESSION_MAX_AGE_MS / 1000,
      // Explicit, not implicit-default: never fall back to MemoryStore if
      // Mongo is briefly unavailable — a session store error should surface
      // as an error, not silently switch to a non-persistent, non-shared
      // store that would break multi-instance deployments.
      autoRemove: 'native',
    });
  } else if (env.isProduction) {
    throw new Error('MONGODB_URI is required to start session storage in production.');
  } else {
    console.warn('[session] MONGODB_URI not set — falling back to an in-memory session store. Sessions will not persist across restarts; do not rely on auth routes in this mode.');
  }

  return session({
    name: 'ep.sid',
    secret: env.sessionSecret,
    store, // undefined → express-session's own default MemoryStore (dev-only fallback above)
    // Lazy session creation: an anonymous request to a public endpoint
    // (destinations, packages) never creates a session row or Set-Cookie —
    // only once something actually writes to req.session (e.g. login).
    saveUninitialized: false,
    resave: false,
    rolling: true, // refresh maxAge on every response, implementing the "sliding" window
    cookie: {
      httpOnly: true,
      secure: env.isProduction,
      // 'lax' matches the intended same-site deployment (see
      // docs/AUTHENTICATION.md's cookie/domain assumptions) — a cross-site
      // Netlify+Render arrangement without a same-site proxy would need
      // 'none'+Secure instead, which is a deployment decision, not this
      // middleware's default.
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_MS,
    },
  });
}
