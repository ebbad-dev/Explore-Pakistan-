import { generateConciergeReply } from './concierge.service.js';
import { ConciergeProviderError } from '../../services/ai/aiProvider.js';
import { ok } from '../../utils/apiResponse.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';

// A single safe, generic message for every provider-side failure — never
// the provider's own error text, never a stack trace (brief §13/§17). The
// real category is logged server-side only, for diagnostics.
const SAFE_UNAVAILABLE_MESSAGE = 'The travel assistant is temporarily unavailable. Please try again shortly.';

export const chat = asyncHandler(async (req, res) => {
  const { message, history } = req.body;
  const startedAt = Date.now();

  // Phase 10G: ties a real AbortSignal to the client's actual connection,
  // so a browser-side cancellation (the frontend's AbortController, on
  // unmount or "new conversation" — see src/main.jsx's ConciergeChat)
  // genuinely stops this request's in-flight Groq call rather than just
  // letting it run to completion for no one. `req.on('close')` fires on a
  // premature disconnect; `res.writableEnded` tells apart "the client hung
  // up early" from the ordinary "we already finished and closed the
  // connection ourselves" case, which also fires `close`.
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
      // The client is already gone — writing a response now would reach
      // no one and risks a "write after end" error on the closed
      // connection. Stop here instead of falling through to the generic
      // error handler.
      console.log('[concierge] client disconnected before completion', { requestId: req.id, durationMs });
      return;
    }
    if (err instanceof ConciergeProviderError) {
      // Safe diagnostic metadata only — never the message/history content,
      // never a raw provider error, never a key (brief §10/§12).
      console.error('[concierge] provider error', {
        requestId: req.id, category: err.category, status: err.status, durationMs,
      });
      throw new ApiError(err.status, SAFE_UNAVAILABLE_MESSAGE);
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

  // Additive only (brief §9) — `reply` keeps its exact prior meaning and
  // shape; `itinerary` is included only when a build_itinerary tool call
  // this turn actually produced a backend-validated result, and is never
  // derived from or substituted for the model's own prose.
  const payload = { reply: result.text };
  if (result.itinerary) {
    payload.itinerary = result.itinerary;
  }

  ok(res, payload);
});
