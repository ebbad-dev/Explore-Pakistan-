import { ConciergeProviderError } from './aiProvider.js';

// Real Groq-backed provider (OpenAI-compatible Chat Completions API — Groq
// does not offer the separate "Responses API" shape). Lazily imports the
// SDK so this file can exist and be unit-tested in shape even when
// GROQ_API_KEY is absent — mirrors src/services/images/cloudinaryProvider.js.
export function createGroqProvider({ apiKey, model, timeoutMs, maxOutputTokens }) {
  if (!apiKey) throw new Error('createGroqProvider requires apiKey');
  if (!model) throw new Error('createGroqProvider requires model');

  let client;
  async function getClient() {
    if (!client) {
      const { default: Groq } = await import('groq-sdk');
      // maxRetries: 0 — the brief's explicit "no automatic retry loop that
      // can multiply API costs" requirement. The SDK's own default (2)
      // would otherwise silently retry a 429/5xx/timeout on every call.
      client = new Groq({ apiKey, timeout: timeoutMs, maxRetries: 0 });
    }
    return client;
  }

  return {
    name: 'groq',
    // `messages` holds only user/assistant/tool turns — the system message
    // is always built fresh from `instructions` here, never supplied by
    // the caller, so there is exactly one place that ever decides what the
    // model's system instructions are (brief §9/§14: never built from or
    // overridable by user/tool content).
    async generateReply({ messages, instructions, tools, signal, finalCall = false }) {
      const { AuthenticationError, PermissionDeniedError, RateLimitError, APIConnectionTimeoutError, APIConnectionError, InternalServerError, APIUserAbortError } = await import('groq-sdk');
      const groq = await getClient();

      const fullMessages = [{ role: 'system', content: instructions }, ...messages];

      let response;
      try {
        // max_completion_tokens bounds the cost/size of every call server-
        // side — never a client-controlled value (brief §11's "bounded
        // output-token allowance"). `tools` is omitted entirely (not sent
        // as an empty array) when there are none, matching the SDK's own
        // "no tools present -> none" default behavior. `signal` (Phase
        // 10G), when the caller's client has disconnected, genuinely
        // aborts this in-flight HTTP request to Groq via the SDK's own
        // request-options support — this is real cancellation, not just
        // abandoning the Promise, so it is honest to call it that.
        response = await groq.chat.completions.create({
          model,
          messages: fullMessages,
          max_completion_tokens: maxOutputTokens,
          ...(tools?.length ? { tools, ...(finalCall ? { tool_choice: "none" } : {}) } : {}),
          ...(/^openai\/gpt-oss-/.test(model) ? { reasoning_effort: "low", include_reasoning: false } : {}),
        }, { signal });
      } catch (err) {
        // Checked by HTTP status first, not only by SDK class — Groq's
        // exported error hierarchy has no dedicated "insufficient quota"
        // class the way some providers do, but a 402 response means the
        // same thing and must be categorized, not fall through to
        // 'unknown'.
        const status = err?.status;
        if (err instanceof APIUserAbortError || signal?.aborted) {
          throw new ConciergeProviderError('The request was cancelled.', { status: 499, category: 'aborted', cause: err });
        }
        if (status === 402) {
          throw new ConciergeProviderError('The travel assistant is temporarily unavailable.', { status: 503, category: 'quota', cause: err });
        }
        if (err instanceof AuthenticationError || err instanceof PermissionDeniedError) {
          throw new ConciergeProviderError('The travel assistant is temporarily unavailable.', { status: 503, category: 'auth', cause: err });
        }
        if (err instanceof RateLimitError) {
          throw new ConciergeProviderError('The travel assistant is temporarily unavailable.', { status: 503, category: 'rate_limited', cause: err });
        }
        if (err instanceof APIConnectionTimeoutError) {
          throw new ConciergeProviderError('The travel assistant is temporarily unavailable.', { status: 503, category: 'timeout', cause: err });
        }
        if (err instanceof APIConnectionError) {
          throw new ConciergeProviderError('The travel assistant is temporarily unavailable.', { status: 503, category: 'network', cause: err });
        }
        if (err instanceof InternalServerError) {
          throw new ConciergeProviderError('The travel assistant is temporarily unavailable.', { status: 503, category: 'unavailable', cause: err });
        }
        throw new ConciergeProviderError('The travel assistant is temporarily unavailable.', { status: 503, category: 'unknown', cause: err });
      }

      const assistantMessage = response?.choices?.[0]?.message;
      if (!assistantMessage) {
        throw new ConciergeProviderError('The travel assistant returned an empty response.', { status: 503, category: 'empty_response' });
      }

      const usage = {
        inputTokens: response?.usage?.prompt_tokens ?? null,
        outputTokens: response?.usage?.completion_tokens ?? null,
      };

      // A tool-calling turn legitimately has `content: null` — that is not
      // an empty/invalid response, it is the model asking to call a tool
      // before it has any text to give. Only the no-tool-calls path is
      // held to the "must be real, non-empty text" rule.
      const toolCalls = assistantMessage.tool_calls?.length
        ? assistantMessage.tool_calls.map((tc) => ({ id: tc.id, name: tc.function?.name, argumentsJson: tc.function?.arguments }))
        : null;

      if (toolCalls) {
        return { text: null, toolCalls, assistantMessage, usage };
      }

      const text = assistantMessage.content;
      if (text === undefined || text === null) {
        throw new ConciergeProviderError('The travel assistant returned an empty response.', { status: 503, category: 'empty_response' });
      }
      if (typeof text !== 'string' || !text.trim()) {
        throw new ConciergeProviderError('The travel assistant returned an invalid response.', { status: 503, category: 'invalid_response' });
      }

      return { text: text.trim(), toolCalls: null, assistantMessage, usage };
    },
  };
}
