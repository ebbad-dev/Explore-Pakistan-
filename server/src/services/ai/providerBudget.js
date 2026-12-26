// Phase 10G: a single, in-process, global throughput guard for the
// shared Groq free-tier quota.

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Configurable via env so an operator can retune without a code change if Groq's published limits are ever revised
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

// Called once per actual provider call about to be made.
export function reserveProviderCallSlot() {
  const now = Date.now();
  rollWindows(now);
  if (dayCount >= maxCallsPerDay()) return { allowed: false, category: 'quota' };
  if (minuteCount >= maxCallsPerMinute()) return { allowed: false, category: 'rate_limited' };
  minuteCount += 1;
  dayCount += 1;
  return { allowed: true };
}

// Test-only: resets both windows so tests don't leak call counts between cases.
export function _resetProviderBudgetForTests() {
  minuteWindowStart = Date.now();
  minuteCount = 0;
  dayWindowStart = Date.now();
  dayCount = 0;
}
