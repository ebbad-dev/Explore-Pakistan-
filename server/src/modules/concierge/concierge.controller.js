import { generateConciergeReply } from './concierge.service.js';
import { localConciergeReply } from './localConcierge.js';
import { ConciergeProviderError } from '../../services/ai/aiProvider.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';

// A single safe, generic message for every provider-side failure — never the provider's own error text
const SAFE_UNAVAILABLE_MESSAGE = 'The travel assistant is temporarily unavailable. Please try again shortly.';

export const chat = asyncHandler(async (req, res) => {
  const { message, history } = req.body;
  const startedAt = Date.now();

  // Ties a real AbortSignal to the client's actual connection
  const controller = new AbortController();
  let clientAborted = false;
  req.on('close', () => {
    if (!res.writableEnded) {
      clientAborted = true;
      controller.abort();
    }
  });

  let result;
  try {
    result = await generateConciergeReply({ message, history, signal: controller.signal });
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    if (clientAborted) {
      // The client is already gone — writing a response now would reach no one and risks a "write after end" error on the
      console.log('[concierge] client disconnected before completion', { requestId: req.id, durationMs });
      return;
    }
    if (err instanceof ConciergeProviderError) {
      // Safe diagnostic metadata only — never the message/history content, never a raw provider error, never a key.
      console.error('[concierge] provider error', {
        requestId: req.id, category: err.category, status: err.status, providerStatus: err.providerStatus, providerCode: err.providerCode, durationMs,
      });
      // No LLM could answer: the rule-based reader answers from the published catalogue instead of an error.
      let local;
      try {
        local = await localConciergeReply({ message });
      } catch (localErr) {
        console.error('[concierge] catalogue fallback failed', { requestId: req.id, error: localErr?.name });
        throw new ApiError(err.status, SAFE_UNAVAILABLE_MESSAGE);
      }
      if (clientAborted) return;
      const payload = { reply: local.text, mode: 'catalogue' };
      if (local.itinerary) payload.itinerary = local.itinerary;
      return ok(res, payload);
    }
    throw err;
  }

  if (clientAborted) return; // resolved right as the client disconnected — nothing to send

  console.log('[concierge] request completed', {
    requestId: req.id,
    durationMs: Date.now() - startedAt,
    usage: result.usage,
    providerCalls: result.providerCalls,
    toolExecutions: result.toolExecutions,
  });

  // Additive only — `reply` keeps its exact prior meaning and shape
  const payload = { reply: result.text };
  if (result.itinerary) {
    payload.itinerary = result.itinerary;
  }

  ok(res, payload);
});
