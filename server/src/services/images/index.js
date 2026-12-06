import { env } from '../../config/env.js';
import { createUnconfiguredProvider } from './unconfiguredProvider.js';
import { createCloudinaryProvider } from './cloudinaryProvider.js';

// Selects the real Cloudinary provider only when all three credentials are
// configured; otherwise falls back to a provider that fails loudly and
// honestly rather than faking success — mirrors
// src/services/email/index.js's getEmailProvider().
let provider;
export function getImageProvider() {
  if (!provider) {
    const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
    provider = (CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET)
      ? createCloudinaryProvider({ cloudName: CLOUDINARY_CLOUD_NAME, apiKey: CLOUDINARY_API_KEY, apiSecret: CLOUDINARY_API_SECRET })
      : createUnconfiguredProvider();
    if (provider.name === 'unconfigured' && env.isProduction) {
      console.warn('[images] WARNING: running in production without Cloudinary configured — admin image uploads are disabled.');
    }
  }
  return provider;
}

// Test-only hook to reset the cached provider between test files.
export function _resetImageProviderForTests() {
  provider = undefined;
}
