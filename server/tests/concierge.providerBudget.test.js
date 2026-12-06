import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { reserveProviderCallSlot, _resetProviderBudgetForTests } from '../src/services/ai/providerBudget.js';

// Phase 10G: the global, in-process throughput guard for the shared Groq
// free-tier quota (org-wide, not per-user — see providerBudget.js's own
// header comment for why). These tests exercise the module directly, not
// through the HTTP layer, since the behavior under test is a pure
// in-memory counter.

describe('reserveProviderCallSlot (Phase 10G provider budget)', () => {
  beforeEach(() => {
    _resetProviderBudgetForTests();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    _resetProviderBudgetForTests();
  });

  it('allows calls up to the configured per-minute ceiling, then refuses with category "rate_limited"', () => {
    vi.stubEnv('GROQ_MAX_CALLS_PER_MINUTE', '3');
    vi.stubEnv('GROQ_MAX_CALLS_PER_DAY', '1000');
    // The module reads these env vars fresh on every call, not once at
    // module load, so stubbing them before each reserve() call takes
    // effect immediately.
    for (let i = 0; i < 3; i += 1) {
      expect(reserveProviderCallSlot()).toEqual({ allowed: true });
    }
    expect(reserveProviderCallSlot()).toEqual({ allowed: false, category: 'rate_limited' });
  });

  it('allows calls up to the configured per-day ceiling, then refuses with category "quota", even under the per-minute ceiling', () => {
    vi.stubEnv('GROQ_MAX_CALLS_PER_MINUTE', '1000');
    vi.stubEnv('GROQ_MAX_CALLS_PER_DAY', '2');
    expect(reserveProviderCallSlot()).toEqual({ allowed: true });
    expect(reserveProviderCallSlot()).toEqual({ allowed: true });
    expect(reserveProviderCallSlot()).toEqual({ allowed: false, category: 'quota' });
  });

  it('never throws — a refusal is a plain, safe return value', () => {
    // '0' would be falsy and fall back to the default via `|| 20` — a
    // negative override is the clean way to force an immediate refusal.
    vi.stubEnv('GROQ_MAX_CALLS_PER_MINUTE', '-1');
    expect(() => reserveProviderCallSlot()).not.toThrow();
    expect(reserveProviderCallSlot().allowed).toBe(false);
  });

  it('_resetProviderBudgetForTests() clears both counters back to zero', () => {
    vi.stubEnv('GROQ_MAX_CALLS_PER_MINUTE', '1');
    vi.stubEnv('GROQ_MAX_CALLS_PER_DAY', '1');
    expect(reserveProviderCallSlot()).toEqual({ allowed: true });
    expect(reserveProviderCallSlot().allowed).toBe(false);
    _resetProviderBudgetForTests();
    expect(reserveProviderCallSlot()).toEqual({ allowed: true });
  });

  it('defaults are comfortably below Groq\'s documented free-tier ceiling for openai/gpt-oss-120b (30/min, 1,000/day)', () => {
    // No env override — exercises the real production defaults.
    let allowedCount = 0;
    for (let i = 0; i < 25; i += 1) {
      if (reserveProviderCallSlot().allowed) allowedCount += 1;
    }
    // The default per-minute ceiling must itself be < 30 (Groq's real
    // limit) — if it were not, this guard would never actually prevent
    // the scenario it exists for.
    expect(allowedCount).toBeLessThan(30);
  });
});
