import { env } from '../../config/env.js';
import { createUnconfiguredProvider } from './unconfiguredProvider.js';
import { createGroqProvider } from './groqProvider.js';
import { createOpenAiCompatibleProvider, createChainProvider } from './openAiCompatibleProvider.js';

// Groq first, then Gemini or OpenRouter when their keys are set; with no key at all the concierge reports itself unconfigured
let provider;
// Test-only: when set, bypasses env-based selection entirely so a test can exercise a "configured and working" provider
let overrideForTests;

export function getAiProvider() {
  if (overrideForTests) return overrideForTests;
  if (!provider) {
    const apiKey = process.env.GROQ_API_KEY;
    const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    const timeoutMs = Number(process.env.GROQ_TIMEOUT_MS) || 20_000;
    const maxOutputTokens = Number(process.env.GROQ_MAX_OUTPUT_TOKENS) || 600;
    // A second model with its own rate limit takes a call the first is throttled on.
    const fallbackModel = process.env.GROQ_FALLBACK_MODEL ?? 'openai/gpt-oss-20b';
    const chain = [];
    if (apiKey) chain.push(createGroqProvider({ apiKey, model, fallbackModel, timeoutMs, maxOutputTokens }));
    if (process.env.GEMINI_API_KEY) chain.push(createOpenAiCompatibleProvider({ kind: 'gemini', apiKey: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL, maxOutputTokens }));
    if (process.env.OPENROUTER_API_KEY) chain.push(createOpenAiCompatibleProvider({ kind: 'openrouter', apiKey: process.env.OPENROUTER_API_KEY, model: process.env.OPENROUTER_MODEL, maxOutputTokens }));
    provider = chain.length > 1 ? createChainProvider(chain) : chain[0] ?? createUnconfiguredProvider();
    if (provider.name === 'unconfigured' && env.isProduction) {
      console.warn('[concierge] WARNING: running in production with no LLM key configured — the AI concierge endpoint is disabled.');
    }
  }
  return provider;
}

// Test-only hook to reset the cached provider between test files.
export function _resetAiProviderForTests() {
  provider = undefined;
  overrideForTests = undefined;
}

// Test-only hook to inject a fake provider directly, bypassing env-based selection.
export function _setAiProviderForTests(fakeProvider) {
  overrideForTests = fakeProvider;
}
