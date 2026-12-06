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
    env: { SESSION_SECRET: 'vitest-only-session-secret-never-used-outside-tests' },
  },
});
