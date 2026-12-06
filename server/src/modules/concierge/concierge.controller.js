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

  let result;
  try {
    result = await generateConciergeReply({ message, history });
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    if (err instanceof ConciergeProviderError) {
      // Safe diagnostic metadata only — never the message/history content,
      // never a raw provider error, never a key (brief §12).
      console.error('[concierge] provider error', {
        requestId: req.id, category: err.category, status: err.status, durationMs,
      });
      throw new ApiError(err.status, SAFE_UNAVAILABLE_MESSAGE);
    }
    throw err;
  }

  console.log('[concierge] request completed', {
    requestId: req.id, durationMs: Date.now() - startedAt, usage: result.usage,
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
