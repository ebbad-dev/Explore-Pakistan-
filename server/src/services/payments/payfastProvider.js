import { PaymentProvider } from './paymentProvider.js';

// PayFast Pakistan (payfast.com.pk) adapter — PayFast was evaluated first
// per the brief because it is the gateway that actually added JazzCash
// (2023) and Easypaisa (2020) as payment instruments alongside cards, a
// real, publicly reported fact (ProPakistani coverage of both
// partnerships), not an assumption.
//
// IMPORTANT — unverified wire protocol: no official PayFast Pakistan API
// reference document could be found or read (the one third-party-hosted
// "Merchant Integration Guide" located during research sits behind a
// Scribd login wall and could not be read). The two-step flow coded below
// — POST for an access token, then POST the transaction — is reconstructed
// from matching descriptions in two independent, unofficial third-party
// SDKs (a Laravel package and a plain-PHP SDK) that both describe this
// same shape. The exact field names, casing and the full set of required
// fields are NOT independently confirmed against an official source or a
// live sandbox, because no PayFast merchant account/credentials exist for
// this project (see docs/PHASE_13_AUDIT.md). Treat every field name below
// as a best-effort placeholder: before this adapter is ever used for a
// real transaction, whoever has real PayFast Pakistan merchant/developer
// credentials must confirm the exact request/response shape against
// PayFast's own current documentation and a live sandbox call, and correct
// this file accordingly. Until that happens, createCheckoutSession below
// will reach a real endpoint only if PAYFAST_MERCHANT_ID and
// PAYFAST_SECURED_KEY are set — which they are not in this project, so in
// practice this adapter is never selected (see index.js) and no code path
// in this codebase has ever executed it against a live server.
const ACCESS_TOKEN_URL = process.env.PAYFAST_BASE_URL
  ? `${process.env.PAYFAST_BASE_URL}/Ecommerce/api/Transaction/getAccessToken`
  : null;
const POST_TRANSACTION_URL = process.env.PAYFAST_BASE_URL
  ? `${process.env.PAYFAST_BASE_URL}/Ecommerce/api/Transaction/PostTransaction`
  : null;

export function createPayfastProvider({ merchantId, securedKey }) {
  async function getAccessToken({ orderRef, amount, currency }) {
    const res = await fetch(ACCESS_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        MERCHANT_ID: merchantId,
        SECURED_KEY: securedKey,
        BASKET_ID: orderRef,
        TXNAMT: String(amount),
        CURRENCY_CODE: currency,
      }),
    });
    if (!res.ok) throw new Error(`PayFast access-token request failed (${res.status}).`);
    const data = await res.json();
    if (!data?.ACCESS_TOKEN) throw new Error('PayFast did not return an access token.');
    return data.ACCESS_TOKEN;
  }

  return new (class PayfastProvider extends PaymentProvider {
    // eslint-disable-next-line class-methods-use-this
    get name() { return 'payfast'; }

    // eslint-disable-next-line class-methods-use-this
    async createCheckoutSession({ orderRef, amount, currency, customerName, customerEmail, returnUrl, cancelUrl }) {
      const accessToken = await getAccessToken({ orderRef, amount, currency });
      const res = await fetch(POST_TRANSACTION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          MERCHANT_ID: merchantId,
          ACCESS_TOKEN: accessToken,
          BASKET_ID: orderRef,
          TXNAMT: String(amount),
          CURRENCY_CODE: currency,
          CUSTOMER_EMAIL_ADDRESS: customerEmail,
          CUSTOMER_NAME: customerName,
          SUCCESS_URL: returnUrl,
          FAILURE_URL: cancelUrl,
        }),
      });
      if (!res.ok) throw new Error(`PayFast transaction request failed (${res.status}).`);
      const data = await res.json();
      // PayFast's own third-party-documented flow returns either a
      // redirect URL or an HTML snippet to embed for 3-D Secure — only
      // the redirect-URL case is wired up here; embedding provider HTML
      // would need separate frontend work once a real response shape is
      // confirmed against a live sandbox.
      if (!data?.REDIRECT_URL) throw new Error('PayFast did not return a redirect URL for this transaction.');
      return { checkoutUrl: data.REDIRECT_URL, method: 'GET', providerOrderId: orderRef };
    }

    // eslint-disable-next-line class-methods-use-this
    async verifyPayment({ providerOrderId }) {
      // PayFast's documented-by-third-parties flow does not expose a
      // separate "query transaction status" endpoint distinct from the
      // ITN/webhook itself in any source found during research — this is
      // intentionally left unimplemented rather than guessed. Until a
      // real status-query endpoint is confirmed, activation for this
      // provider must rely solely on parseWebhookEvent below, and this
      // method always reports 'pending'.
      return { status: 'pending', providerTransactionId: null, raw: { providerOrderId, note: 'PayFast server-to-server status query not implemented — unverified protocol, see file header.' } };
    }

    // eslint-disable-next-line class-methods-use-this
    parseWebhookEvent(req) {
      // Signature verification is deliberately NOT implemented here: the
      // exact ITN signature algorithm could not be confirmed from any
      // source found during research (see file header). Calling this
      // before that is fixed would accept an unverified webhook as if it
      // were authentic, which is worse than refusing it outright.
      throw new Error('PayFast webhook signature verification is not implemented — see server/src/services/payments/payfastProvider.js header before enabling this provider.');
    }
  })();
}
