import { z } from 'zod';

// Caps chosen to bound both cost and abuse surface, not arbitrary
const MAX_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_ITEMS = 12;
const MAX_HISTORY_ITEM_LENGTH = 2000;

// Only `user`/`assistant` are ever accepted from the client
const historyItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1, 'A history entry cannot be empty.').max(MAX_HISTORY_ITEM_LENGTH),
}).strict();

export const conciergeChatSchema = z.object({
  message: z.string().trim().min(1, 'A message is required.').max(MAX_MESSAGE_LENGTH),
  history: z.array(historyItemSchema).max(MAX_HISTORY_ITEMS, `History is limited to the last ${MAX_HISTORY_ITEMS} messages.`).optional().default([]),
}).strict();
