// Bounded active-conversation context management.
const MAX_CONTEXT_TURNS = 6; // a "turn" is one user message plus the assistant reply that followed it
const MAX_CONTEXT_CHARS = 6000; // aggregate character budget across every retained history message (not the current message)

// Groups a flat, chronological message list into [user, assistant?] turns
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

// Builds the exact, ordered `{role, content}` array to send to the provider for this turn: normalized prior history
export function buildConversationMessages({ history = [], message }) {
  const trimmedMessage = message.trim();

  // Defensive normalization — by the time this runs, `history` has already passed the strict Zod schema
  const normalized = history
    .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim().length > 0)
    .map((h) => ({ role: h.role, content: h.content.trim() }));

  // Drops a trailing duplicate of the message about to be appended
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
