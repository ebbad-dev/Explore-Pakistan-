// Bounded active-conversation context management (Phase 10D).
//
// Most of what the brief's §4 asks for is already enforced one layer up,
// at the HTTP boundary (concierge.validation.js's `.strict()` Zod schema):
// role is already restricted to `user`/`assistant` (a client-supplied
// `system`/`developer`/`tool` role is already a 400, never reaches this
// file), history is already capped at 12 items of <=2000 chars each, and
// malformed history is already rejected outright rather than "safely
// normalized" — matching the existing "never silently truncate" principle
// this app already follows everywhere else. This module's actual job is
// what that per-item validation cannot express: an *aggregate* context
// budget across the whole retained conversation, de-duplicating a
// just-typed message that a caller's `history` might already include, and
// trimming the oldest turns — never a message's own content — when the
// retained conversation would otherwise be too large for this milestone's
// Groq Free-plan-conscious budget.
const MAX_CONTEXT_TURNS = 6; // a "turn" is one user message plus the assistant reply that followed it
const MAX_CONTEXT_CHARS = 6000; // aggregate character budget across every retained history message (not the current message)

// Groups a flat, chronological message list into [user, assistant?] turns
// — a trailing user message with no assistant reply yet (should not
// normally occur, since the current turn is appended separately by
// buildConversationMessages, but handled safely) becomes its own
// single-item group rather than being silently dropped or merged.
function groupIntoTurns(messages) {
  const turns = [];
  let i = 0;
  while (i < messages.length) {
    if (messages[i].role === 'user' && messages[i + 1]?.role === 'assistant') {
      turns.push([messages[i], messages[i + 1]]);
      i += 2;
    } else {
      turns.push([messages[i]]);
      i += 1;
    }
  }
  return turns;
}

function totalChars(turns) {
  return turns.reduce((sum, turn) => sum + turn.reduce((s, m) => s + m.content.length, 0), 0);
}

// Builds the exact, ordered `{role, content}` array to send to the
// provider for this turn: normalized prior history, with the current
// message appended exactly once at the end. Never mutates its inputs.
export function buildConversationMessages({ history = [], message }) {
  const trimmedMessage = message.trim();

  // Defensive normalization — by the time this runs, `history` has
  // already passed the strict Zod schema (role enum, per-item length,
  // `.strict()` object shape), so this is a second, cheap safety net, not
  // the primary enforcement point.
  const normalized = history
    .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim().length > 0)
    .map((h) => ({ role: h.role, content: h.content.trim() }));

  // Drops a trailing duplicate of the message about to be appended — a
  // caller that already included the just-typed message as the last
  // history entry must not end up with it sent to the model twice.
  let working = normalized;
  const last = working.at(-1);
  if (last && last.role === 'user' && last.content === trimmedMessage) {
    working = working.slice(0, -1);
  }

  let turns = groupIntoTurns(working);
  while (turns.length > 0 && (turns.length > MAX_CONTEXT_TURNS || totalChars(turns) > MAX_CONTEXT_CHARS)) {
    turns = turns.slice(1); // drop the oldest turn, never part of a turn
  }

  return [...turns.flatMap((t) => t), { role: 'user', content: trimmedMessage }];
}

export const CONTEXT_LIMITS = { MAX_CONTEXT_TURNS, MAX_CONTEXT_CHARS };
