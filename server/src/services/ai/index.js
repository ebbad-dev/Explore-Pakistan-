import { env } from '../../config/env.js';
import { createUnconfiguredProvider } from './unconfiguredProvider.js';
import { createGroqProvider } from './groqProvider.js';

// Selects the real Groq provider only when an API key is configured;
// otherwise falls back to a provider that fails loudly and honestly
// (503, never a fabricated reply) — mirrors
// src/services/images/index.js's getImageProvider() exactly. Unlike the
// email provider, there is deliberately no silent "mock" fallback here:
// the brief is explicit that a missing/unconfigured provider must never
// produce a fake assistant response.
let provider;
// Test-only: when set, bypasses env-based selection entirely so a test can
// exercise a "configured and working" (or "configured and failing")
// provider without real credentials — mirrors the _resetXForTests
// convention already used by the email/image provider modules, extended
// with a setter because this provider's unconfigured path is a hard
// failure rather than a usable mock, so tests need another way to reach
// the success/error-mapping paths.
let overrideForTests;

export function getAiProvider() {
  if (overrideForTests) return overrideForTests;
  if (!provider) {
    const apiKey = process.env.GROQ_API_KEY;
    const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    const timeoutMs = Number(process.env.GROQ_TIMEOUT_MS) || 30_000;
    const maxOutputTokens = Number(process.env.GROQ_MAX_OUTPUT_TOKENS) || 600;
    provider = apiKey ? createGroqProvider({ apiKey, model, timeoutMs, maxOutputTokens }) : createUnconfiguredProvider();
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

// Test-only hook to inject a fake provider directly, bypassing env-based
// selection (see `overrideForTests` above).
export function _setAiProviderForTests(fakeProvider) {
  overrideForTests = fakeProvider;
}
