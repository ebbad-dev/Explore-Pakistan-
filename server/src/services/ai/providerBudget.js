// Phase 10G: a single, in-process, global throughput guard for the
// shared Groq free-tier quota.
//
// Groq's documented free-tier limits for openai/gpt-oss-120b (console.
// groq.com/docs/rate-limits, re-verified for Phase 10G) are 30 requests/
// minute and 1,000 requests/day — and critically, those limits apply
// per *organization* (i.e. per API key), not per end user. The existing
// per-IP/per-account rate limiter in concierge.routes.js bounds how much
// any *one* visitor can do, but it cannot bound the *aggregate* across
// every visitor hitting this single shared key at once — enough
// different guests/accounts, each individually well under their own
// limit, could still collectively exceed Groq's org-wide ceiling. When
// that happens the failure would otherwise surface as a scattered,
// hard-to-diagnose 429 from the provider for whichever request happened
// to be the one that tipped it over.
//
// This guard converts that into one honest, predictable, server-raised
// 503 *before* a provider call is ever made — never a fabricated reply,
// matching this module's standing rule. It is deliberately conservative
// (configurable below Groq's published ceiling, never at or above it) so
// the app itself never becomes the reason the account's quota is
// exhausted at an unpredictable moment.
//
// Deliberately in-process, not Redis/shared-store backed: this app runs
// as a single server instance (see app.js's trust-proxy comment, written
// for a single Render-style instance behind one reverse proxy). An
// in-memory counter is correct and sufficient here. If this app is ever
// horizontally scaled to multiple instances, this guard would need to
// move to a shared store to remain accurate — each instance would
// otherwise track its own independent budget, under-protecting the
// actually-shared Groq quota. That is a known limitation, not something
// this module can detect or warn about at runtime, so it is documented
// here instead.

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Configurable via env so an operator can retune without a code change if
// Groq's published limits are ever revised — defaults are comfortably
// below the documented free-tier ceiling (30/min, 1,000/day), leaving
// headroom for the fact that one user "turn" can itself make up to
// MAX_PROVIDER_CALLS (3) of these calls. Read fresh on every call, not
// cached at module load, so an operator's env change takes effect without
// a restart and so tests can exercise both ceilings independently.
function maxCallsPerMinute() { return Number(process.env.GROQ_MAX_CALLS_PER_MINUTE) || 20; }
function maxCallsPerDay() { return Number(process.env.GROQ_MAX_CALLS_PER_DAY) || 800; }

let minuteWindowStart = Date.now();
let minuteCount = 0;
let dayWindowStart = Date.now();
let dayCount = 0;

function rollWindows(now) {
  if (now - minuteWindowStart >= MINUTE_MS) { minuteWindowStart = now; minuteCount = 0; }
  if (now - dayWindowStart >= DAY_MS) { dayWindowStart = now; dayCount = 0; }
}

// Called once per actual provider call about to be made (not once per
// user request — a turn with tool calls can make up to MAX_PROVIDER_CALLS
// of these; see concierge.service.js). Never throws; returns a plain
// result the caller maps to the existing ConciergeProviderError
// categories ('rate_limited' for the per-minute ceiling, 'quota' for the
// per-day one), reusing categories the controller already maps to one
// safe message — no new client-facing behavior to design.
export function reserveProviderCallSlot() {
  const now = Date.now();
  rollWindows(now);
  if (dayCount >= maxCallsPerDay()) return { allowed: false, category: 'quota' };
  if (minuteCount >= maxCallsPerMinute()) return { allowed: false, category: 'rate_limited' };
  minuteCount += 1;
  dayCount += 1;
  return { allowed: true };
}

// Test-only: resets both windows so tests don't leak call counts between
// cases (mirrors every other provider module's `_resetXForTests`
// convention in this folder).
export function _resetProviderBudgetForTests() {
  minuteWindowStart = Date.now();
  minuteCount = 0;
  dayWindowStart = Date.now();
  dayCount = 0;
}
