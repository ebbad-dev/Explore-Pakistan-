// Adapter for the real, Groq-backed travel concierge
// (server/src/modules/concierge — Phases 10B-10E). This is the only place
// the frontend knows the endpoint's request/response shape; everywhere
// else (ConciergeChat et al.) just calls sendConciergeMessage() and gets
// back `{ reply, itinerary }`.
//
// There is no provider SDK or API key here — the backend alone talks to
// Groq. This module only ever calls Explore Pakistan's own API.

import { mutateWithCsrf } from './csrf.js';

// Mirrors the backend's own bound (concierge.validation.js: history max 12
// items) — trimming here is a courtesy to avoid sending an oversized
// payload; the backend remains the authoritative, final trimmer (Phase
// 10D's contextManager.js), so this is deliberately generous, not exact.
const MAX_HISTORY_MESSAGES = 12;

// `history` must contain only prior user/assistant turns — no error
// messages, loading markers, tool internals, or system/developer content
// (brief §5). Callers are expected to have already filtered to that; this
// adapter only shapes and bounds what it's given, trusting its one real
// caller (ConciergeChat) to have excluded anything else.
export async function sendConciergeMessage({ message, history } = {}, { signal } = {}) {
  const body = { message };
  if (history?.length) {
    body.history = history.slice(-MAX_HISTORY_MESSAGES).map(({ role, content }) => ({ role, content }));
  }
  const data = await mutateWithCsrf('/concierge/chat', { body, signal });
  return { reply: data.reply, itinerary: data.itinerary ?? null };
}
