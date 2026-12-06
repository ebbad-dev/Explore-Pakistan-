// AI concierge provider abstraction. Nothing outside this folder (and the
// concierge service that consumes it) should import the Groq SDK directly —
// callers depend only on generateReply(), the same pattern as
// src/services/email's and src/services/images' provider abstractions, so
// swapping or mocking the provider never touches the concierge controller
// or route.
//
// Contract: generateReply({ message, history, instructions }) ->
//   Promise<{ text: string, usage: { inputTokens: number|null, outputTokens: number|null } }>
// Throws ConciergeProviderError on any failure. Never resolves with a
// fabricated reply for a call that didn't actually happen — see
// unconfiguredProvider.js.

// `category` is for internal diagnostics/logging only (never shown to the
// client — the controller maps every category to the same safe, generic
// message) so a provider failure can be told apart from a missing-config
// one in server logs without ever leaking a raw provider error string.
export const CONCIERGE_ERROR_CATEGORIES = [
  'unconfigured', 'auth', 'quota', 'rate_limited', 'timeout',
  'unavailable', 'network', 'empty_response', 'invalid_response', 'unknown',
];

export class ConciergeProviderError extends Error {
  constructor(message, { status = 503, category = 'unknown', cause } = {}) {
    super(message);
    this.name = 'ConciergeProviderError';
    this.status = status;
    this.category = category;
    this.cause = cause;
  }
}
