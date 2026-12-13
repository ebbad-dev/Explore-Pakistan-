import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    hookTimeout: 180_000,
    testTimeout: 30_000,
    setupFiles: ['./tests/setup.js'],
    // Not a production secret — env.js requires SESSION_SECRET to be set at
    // all (fail-safe instead of a hardcoded default); this just satisfies
    // that check for the test run.
    //
    // MONGODB_URI is forced empty here (overriding whatever a local .env
    // happens to set for real local dev, e.g. a real Mongo at
    // 127.0.0.1:27017) so every test run — regardless of the developer's
    // own .env or whether a local Mongo service happens to be running —
    // hits session.js's own documented in-memory session-store fallback
    // instead of connect-mongo trying to reach a real database. Each test
    // file's own mongoose connection still goes through dbTestHelper.js's
    // isolated MongoMemoryServer; this only concerns the separate
    // connect-mongo session store, which has no equivalent per-file
    // override and would otherwise silently depend on the host machine's
    // environment to pass.
    env: { SESSION_SECRET: 'vitest-only-session-secret-never-used-outside-tests', MONGODB_URI: '' },
  },
});
