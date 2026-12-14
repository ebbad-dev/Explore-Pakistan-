import crypto from 'node:crypto';
import { PaymentProvider } from './paymentProvider.js';

// Safepay (getsafepay.com) adapter — the brief's documented alternative to
// PayFast. Reconstructed from Safepay's public help-center articles and
// SDK READMEs (sandbox base URL, public/secret API keys, a webhook secret
// found under Developers > API > Endpoints, and a tracker-token-based
// checkout redirect), since no credentials exist for this project to test
// against directly (see docs/PHASE_13_AUDIT.md). Two different order-
// creation endpoint paths appear across sources of differing age
// (`/order/v1/init` in an older example, `/order/payments/v3/` in the
// current Node SDK's example) — this adapter uses the newer one, but it
// has not been exercised against a live sandbox and must be confirmed by
// whoever obtains real Safepay sandbox credentials before going live.
//
// Webhook signature: Safepay's own docs describe an HMAC signature sent in
// an `X-SFPY-SIGNATURE` header, computed from the raw webhook body using
// the merchant's webhook secret, hex-encoded. The specific hash algorithm
// (assumed SHA-256 below, the overwhelmingly standard default for this
// pattern) is not stated explicitly in any source found during research —
// if that assumption is wrong, a genuine webhook will simply fail to
// verify (fail closed, never fail open) until corrected.
const SANDBOX_BASE_URL = 'https://sandbox.api.getsafepay.com';
const PRODUCTION_BASE_URL = 'https://api.getsafepay.com';

export function createSafepayProvider({ apiKey, secretKey, webhookSecret, sandbox = true }) {
  const baseUrl = sandbox ? SANDBOX_BASE_URL : PRODUCTION_BASE_URL;

  return new (class SafepayProvider extends PaymentProvider {
    // eslint-disable-next-line class-methods-use-this
    get name() { return 'safepay'; }

    // eslint-disable-next-line class-methods-use-this
    async createCheckoutSession({ orderRef, amount, currency, returnUrl, cancelUrl }) {
      const res = await fetch(`${baseUrl}/order/payments/v3/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          client: apiKey,
          amount: Math.round(amount * 100), // minor units, matching the SDK examples' integer amounts
          currency,
          merchant_metadata: { order_ref: orderRef },
          intent: 'CYBERSOURCE',
          mode: 'payment',
        }),
      });
      if (!res.ok) throw new Error(`Safepay order creation failed (${res.status}).`);
      const data = await res.json();
      const tracker = data?.data?.tracker || data?.tracker;
      if (!tracker) throw new Error('Safepay did not return a tracker token for this order.');

      const checkoutUrl = new URL('/checkout/', sandbox ? 'https://sandbox.getsafepay.com' : 'https://getsafepay.com');
      checkoutUrl.searchParams.set('tracker', tracker);
      checkoutUrl.searchParams.set('source', 'hosted');
      checkoutUrl.searchParams.set('env', sandbox ? 'sandbox' : 'production');
      checkoutUrl.searchParams.set('cancel_url', cancelUrl);
      checkoutUrl.searchParams.set('redirect_url', returnUrl);

      return { checkoutUrl: checkoutUrl.toString(), method: 'GET', providerOrderId: tracker };
    }

    // eslint-disable-next-line class-methods-use-this
    async verifyPayment({ providerOrderId }) {
      const res = await fetch(`${baseUrl}/order/v1/${encodeURIComponent(providerOrderId)}/`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!res.ok) return { status: 'pending', providerTransactionId: null, raw: { httpStatus: res.status } };
      const data = await res.json();
      const state = data?.data?.state || data?.state;
      const status = state === 'TRACKER_ENDED' || state === 'paid' ? 'completed'
        : state === 'failed' || state === 'TRACKER_CANCELLED' ? 'failed'
        : 'pending';
      return { status, providerTransactionId: data?.data?.id || data?.id || null, raw: data };
    }

    parseWebhookEvent(req) {
      const signature = req.headers['x-sfpy-signature'];
      if (!signature) throw new Error('Missing Safepay webhook signature header.');

      const rawBody = req.rawBody || JSON.stringify(req.body || {});
      const expected = crypto.createHmac('sha256', secretKey || webhookSecret || '').update(rawBody).digest('hex');
      const a = Buffer.from(String(signature));
      const b = Buffer.from(expected);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        throw new Error('Safepay webhook signature did not verify.');
      }

      const body = req.body || {};
      const tracker = body?.tracker || body?.data?.tracker;
      const state = body?.type || body?.data?.state;
      const status = String(state).toLowerCase().includes('fail') ? 'failed' : 'completed';
      return {
        providerOrderId: tracker,
        providerTransactionId: body?.data?.id || body?.id || null,
        status,
        raw: body,
      };
    }
  })();
}
