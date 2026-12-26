// Adapter for the real, Groq-backed travel concierge.

import { mutateWithCsrf } from './csrf.js';

// Mirrors the backend's own bound — trimming here is a courtesy to avoid sending an oversized payload
const MAX_HISTORY_MESSAGES = 12;

// `history` must contain only prior user/assistant turns — no error messages, loading markers, tool internals
export async function sendConciergeMessage({ message, history } = {}, { signal } = {}) {
  const body = { message };
  if (history?.length) {
    body.history = history.slice(-MAX_HISTORY_MESSAGES).map(({ role, content }) => ({ role, content }));
  }
  const data = await mutateWithCsrf('/concierge/chat', { body, signal });
  return { reply: data.reply, itinerary: data.itinerary ?? null };
}
