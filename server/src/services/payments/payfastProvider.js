import { PaymentProvider } from './paymentProvider.js';

// PayFast Pakistan adapter — PayFast was evaluated first per the brief because it is the gateway that actually added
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
      // PayFast's own third-party-documented flow returns either a redirect URL or an HTML snippet to embed for 3-D Secure
      if (!data?.REDIRECT_URL) throw new Error('PayFast did not return a redirect URL for this transaction.');
      return { checkoutUrl: data.REDIRECT_URL, method: 'GET', providerOrderId: orderRef };
    }

    // eslint-disable-next-line class-methods-use-this
    async verifyPayment({ providerOrderId }) {
      // PayFast's documented-by-third-parties flow does not expose a separate "query transaction status" endpoint distinct from
      return { status: 'pending', providerTransactionId: null, raw: { providerOrderId, note: 'PayFast server-to-server status query not implemented — unverified protocol, see file header.' } };
    }

    // eslint-disable-next-line class-methods-use-this
    parseWebhookEvent(req) {
      // Signature verification is deliberately NOT implemented here
      throw new Error('PayFast webhook signature verification is not implemented — see server/src/services/payments/payfastProvider.js header before enabling this provider.');
    }
  })();
}
