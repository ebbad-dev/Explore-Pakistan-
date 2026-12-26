import { ConciergeProviderError } from './aiProvider.js';

// A second LLM behind the same interface as Groq: Gemini or OpenRouter, both of which speak the OpenAI chat format.
// Free OpenRouter models come and go or get busy, so it is given a list and moves to the next by itself.
const PRESETS = {
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', models: ['gemini-3.5-flash-lite'] },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', models: ['nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-31b-it:free', 'z-ai/glm-5.3:free'] },
};

// Gemini's function schemas reject JSON-schema type arrays, so `[type, 'null']` goes back to a single type.
function plainTools(tools) {
  return JSON.parse(JSON.stringify(tools), (key, value) => {
    if (key === 'type' && Array.isArray(value)) return value.find((t) => t !== 'null');
    if (key === 'enum' && Array.isArray(value)) return value.filter((v) => v !== null);
    return value;
  });
}

const fail = (category, status = null) => new ConciergeProviderError('The travel assistant is temporarily unavailable.', { status: 503, category, providerStatus: status });

export function createOpenAiCompatibleProvider({ kind, apiKey, model, timeoutMs = 15_000, maxOutputTokens = 600, fetchImpl = fetch }) {
  const preset = PRESETS[kind];
  if (!preset) throw new Error(`Unknown fallback LLM "${kind}"`);
  if (!apiKey) throw new Error('createOpenAiCompatibleProvider requires apiKey');
  // GEMINI_MODEL / OPENROUTER_MODEL may name one model or a comma-separated list.
  const useModels = model ? String(model).split(',').map((m) => m.trim()).filter(Boolean) : preset.models;

  return {
    name: kind,
    async generateReply({ messages, instructions, tools, signal, finalCall = false }) {
      const timeout = AbortSignal.timeout(timeoutMs);
      const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
      let res;
      try {
        res = await fetchImpl(`${preset.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model: useModels[0],
            ...(kind === 'openrouter' && useModels.length > 1 ? { models: useModels } : {}),
            messages: [{ role: 'system', content: instructions }, ...messages],
            max_tokens: maxOutputTokens,
            ...(tools?.length && !finalCall ? { tools: plainTools(tools) } : {}),
          }),
          signal: combined,
        });
      } catch (err) {
        if (signal?.aborted) throw new ConciergeProviderError('The request was cancelled.', { status: 499, category: 'aborted', cause: err });
        throw fail(timeout.aborted ? 'timeout' : 'network');
      }
      if (!res.ok) {
        const category = res.status === 429 ? 'rate_limited' : res.status === 401 || res.status === 403 ? 'auth' : res.status === 402 ? 'quota' : res.status >= 500 ? 'unavailable' : 'unknown';
        throw fail(category, res.status);
      }
      const body = await res.json().catch(() => null);
      const assistantMessage = body?.choices?.[0]?.message;
      if (!assistantMessage) throw fail('empty_response', res.status);
      const usage = { inputTokens: body?.usage?.prompt_tokens ?? null, outputTokens: body?.usage?.completion_tokens ?? null };
      const toolCalls = assistantMessage.tool_calls?.length
        ? assistantMessage.tool_calls.map((tc) => ({ id: tc.id, name: tc.function?.name, argumentsJson: tc.function?.arguments }))
        : null;
      if (toolCalls) return { text: null, toolCalls, assistantMessage, usage };
      const text = typeof assistantMessage.content === 'string' ? assistantMessage.content.trim() : '';
      if (!text) throw fail('empty_response', res.status);
      return { text, toolCalls: null, assistantMessage: { role: 'assistant', content: text }, usage };
    },
  };
}

// Tries each provider in order; a cancelled request is never handed on.
export function createChainProvider(providers) {
  return {
    name: providers.map((p) => p.name).join('>'),
    async generateReply(args) {
      let last;
      for (const provider of providers) {
        try {
          return await provider.generateReply(args);
        } catch (err) {
          if (!(err instanceof ConciergeProviderError) || err.category === 'aborted' || args.signal?.aborted) throw err;
          last = err;
        }
      }
      throw last;
    },
  };
}
