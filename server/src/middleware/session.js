import session from 'express-session';
import MongoStore from 'connect-mongo';
import { env } from '../config/env.js';

// 7-day sliding session: a day of inactivity doesn't lose it, two weeks of inactivity does.
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function createSessionMiddleware() {
  // The app already runs in a deliberate degraded mode without MONGODB_URI — see server.js.
  let store;
  if (env.mongoUri) {
    store = MongoStore.create({
      mongoUrl: env.mongoUri,
      collectionName: 'sessions',
      ttl: SESSION_MAX_AGE_MS / 1000,
      // Explicit, not implicit-default: never fall back to MemoryStore if Mongo is briefly unavailable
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
    // Lazy session creation: an anonymous request to a public endpoint never creates a session row or Set-Cookie
    saveUninitialized: false,
    resave: false,
    rolling: true, // refresh maxAge on every response, implementing the "sliding" window
    cookie: {
      httpOnly: true,
      secure: env.isProduction,
      // 'lax' matches the intended same-site deployment — a cross-site Netlify+Render arrangement without a same-site proxy
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_MS,
    },
  });
}
