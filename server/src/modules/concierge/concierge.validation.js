import { z } from 'zod';

// Caps chosen to bound both cost (every extra character is tokens paid
// for) and abuse surface, not arbitrary — see concierge.routes.js's rate
// limiter for the companion per-account/IP throttle.
const MAX_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_ITEMS = 12;
const MAX_HISTORY_ITEM_LENGTH = 2000;

// Only `user`/`assistant` are ever accepted from the client — a `system`
// or `developer` role here would let a client inject its own instructions
// alongside (or instead of) the server-controlled ones built in
// concierge.service.js. `.strict()` throughout so a client-supplied
// `model`, `temperature`, or any other provider parameter is rejected
// outright (400), never silently dropped or forwarded to the provider.
const historyItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1, 'A history entry cannot be empty.').max(MAX_HISTORY_ITEM_LENGTH),
}).strict();

export const conciergeChatSchema = z.object({
  message: z.string().trim().min(1, 'A message is required.').max(MAX_MESSAGE_LENGTH),
  history: z.array(historyItemSchema).max(MAX_HISTORY_ITEMS, `History is limited to the last ${MAX_HISTORY_ITEMS} messages.`).optional().default([]),
}).strict();
