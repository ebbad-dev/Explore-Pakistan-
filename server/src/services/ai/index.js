import { env } from '../../config/env.js';
import { createUnconfiguredProvider } from './unconfiguredProvider.js';
import { createGroqProvider } from './groqProvider.js';

// Selects the real Groq provider only when an API key is configured
let provider;
// Test-only: when set, bypasses env-based selection entirely so a test can exercise a "configured and working" provider
let overrideForTests;

export function getAiProvider() {
  if (overrideForTests) return overrideForTests;
  if (!provider) {
    const apiKey = process.env.GROQ_API_KEY;
    const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    const timeoutMs = Number(process.env.GROQ_TIMEOUT_MS) || 30_000;
    const maxOutputTokens = Number(process.env.GROQ_MAX_OUTPUT_TOKENS) || 600;
    // A second model with its own rate limit takes a call the first is throttled on.
    const fallbackModel = process.env.GROQ_FALLBACK_MODEL ?? 'openai/gpt-oss-20b';
    provider = apiKey ? createGroqProvider({ apiKey, model, fallbackModel, timeoutMs, maxOutputTokens }) : createUnconfiguredProvider();
    if (provider.name === 'unconfigured' && env.isProduction) {
      console.warn('[concierge] WARNING: running in production without Groq configured — the AI concierge endpoint is disabled.');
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
