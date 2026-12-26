import { beforeEach } from 'vitest';
import { _resetProviderBudgetForTests } from '../src/services/ai/providerBudget.js';

// Phase 10G's global in-process Groq throughput guard (providerBudget.js)
// is a real, shared, module-level counter — deliberately so
beforeEach(() => {
  _resetProviderBudgetForTests();
});
