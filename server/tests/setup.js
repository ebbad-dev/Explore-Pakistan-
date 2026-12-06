import { beforeEach } from 'vitest';
import { _resetProviderBudgetForTests } from '../src/services/ai/providerBudget.js';

// Phase 10G's global in-process Groq throughput guard (providerBudget.js)
// is a real, shared, module-level counter — deliberately so, since that
// is exactly what makes it an effective guard against the *aggregate*
// call volume across every request, in production. In the test suite,
// though, dozens of unrelated test files each make several provider
// calls in the same process, and without a reset between tests, an
// unrelated later test would start failing once the earlier tests' calls
// had already used up the per-minute/per-day budget — not a real bug in
// the guard, just cross-test leakage from a deliberately-shared counter.
// Resetting it before every test keeps each test's own assertions about
// its own call count meaningful, the same way clearTestDb() resets the
// database between tests, without weakening the guard itself or
// special-casing it to a no-op under NODE_ENV=test.
beforeEach(() => {
  _resetProviderBudgetForTests();
});
