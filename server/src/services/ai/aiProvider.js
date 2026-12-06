// AI concierge provider abstraction. Nothing outside this folder (and the
// concierge service that consumes it) should import the Groq SDK directly —
// callers depend only on generateReply(), the same pattern as
// src/services/email's and src/services/images' provider abstractions, so
// swapping or mocking the provider never touches the concierge controller
// or route.
//
// Contract (extended in Phase 10C to support tool calling, while
// preserving the Phase 10B text-only behavior for a call made without
// `tools`):
//
//   generateReply({ messages, instructions, tools?, signal? }) -> Promise<{
//     text: string | null,                 // null when the model made tool calls instead of finishing
//     toolCalls: Array<{ id, name, argumentsJson }> | null,
//     assistantMessage: object,             // the raw provider-shaped assistant message, to echo back verbatim in the next call when continuing a tool-calling turn — internal to the provider/service layer only, never returned to a controller or the frontend
//     usage: { inputTokens: number|null, outputTokens: number|null },
//   }>
//
// `messages` replaces Phase 10B's `{ message, history }` split — the
// caller (concierge.service.js) now owns building and growing the full
// message array itself (system + history + user + , once tool calls
// happen, the assistant/tool turns), since a tool-calling conversation
// needs to append to the same array across multiple provider calls, not
// just a fixed "history so far" snapshot.
//
// Throws ConciergeProviderError on any failure. Never resolves with a
// fabricated reply for a call that didn't actually happen — see
// unconfiguredProvider.js.

// `category` is for internal diagnostics/logging only (never shown to the
// client — the controller maps every category to the same safe, generic
// message) so a provider failure can be told apart from a missing-config
// one in server logs without ever leaking a raw provider error string.
export const CONCIERGE_ERROR_CATEGORIES = [
  'unconfigured', 'auth', 'quota', 'rate_limited', 'timeout',
  'unavailable', 'network', 'empty_response', 'invalid_response', 'aborted', 'unknown',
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
