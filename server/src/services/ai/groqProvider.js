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
    async generateReply({ message, history = [], instructions }) {
      const { AuthenticationError, PermissionDeniedError, RateLimitError, APIConnectionTimeoutError, APIConnectionError, InternalServerError } = await import('groq-sdk');
      const groq = await getClient();

      const messages = [
        { role: 'system', content: instructions },
        ...history.map((h) => ({ role: h.role, content: h.content })),
        { role: 'user', content: message },
      ];

      let response;
      try {
        // max_completion_tokens bounds the cost/size of every call server-
        // side — never a client-controlled value (brief §11's "bounded
        // output-token allowance").
        response = await groq.chat.completions.create({ model, messages, max_completion_tokens: maxOutputTokens });
      } catch (err) {
        // Checked by HTTP status first, not only by SDK class — Groq's
        // exported error hierarchy has no dedicated "insufficient quota"
        // class the way some providers do, but a 402 response means the
        // same thing and must be categorized, not fall through to
        // 'unknown'.
        const status = err?.status;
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

      const text = response?.choices?.[0]?.message?.content;
      if (text === undefined || text === null) {
        throw new ConciergeProviderError('The travel assistant returned an empty response.', { status: 503, category: 'empty_response' });
      }
      if (typeof text !== 'string' || !text.trim()) {
        throw new ConciergeProviderError('The travel assistant returned an invalid response.', { status: 503, category: 'invalid_response' });
      }

      return {
        text: text.trim(),
        usage: {
          inputTokens: response?.usage?.prompt_tokens ?? null,
          outputTokens: response?.usage?.completion_tokens ?? null,
        },
      };
    },
  };
}
