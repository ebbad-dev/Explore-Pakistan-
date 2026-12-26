import { env } from '../../config/env.js';
import { createMockProvider } from './mockProvider.js';
import { createPayfastProvider } from './payfastProvider.js';
import { createSafepayProvider } from './safepayProvider.js';

// Mirrors server/src/services/email/index.js's selection pattern exactly: pick the first real, fully-configured provider
const safepayReady = () => Boolean(process.env.SAFEPAY_API_KEY && process.env.SAFEPAY_SECRET_KEY &&
  process.env.SAFEPAY_WEBHOOK_SECRET && ['sandbox', 'production'].includes(process.env.SAFEPAY_ENV));
let provider;
export function getPaymentProvider() {
  if (!provider) {
    if (process.env.PAYFAST_MERCHANT_ID && process.env.PAYFAST_SECURED_KEY) {
      provider = createPayfastProvider({
        merchantId: process.env.PAYFAST_MERCHANT_ID,
        securedKey: process.env.PAYFAST_SECURED_KEY,
      });
    } else if (safepayReady()) {
      provider = createSafepayProvider({
        apiKey: process.env.SAFEPAY_API_KEY,
        secretKey: process.env.SAFEPAY_SECRET_KEY,
        webhookSecret: process.env.SAFEPAY_WEBHOOK_SECRET,
        sandbox: process.env.SAFEPAY_ENV !== 'production',
      });
    } else {
      provider = createMockProvider();
      if (env.isProduction) {
        console.warn('[payments] WARNING: running in production with the mock payment provider — no real checkout is possible, and none will be simulated.');
      }
    }
  }
  return provider;
}

// True only when a real provider is actually configured
export function isRealPaymentProviderConfigured() {
  return Boolean(
    (process.env.PAYFAST_MERCHANT_ID && process.env.PAYFAST_SECURED_KEY)
    || safepayReady(),
  );
}

export function _resetPaymentProviderForTests() {
  provider = undefined;
}
