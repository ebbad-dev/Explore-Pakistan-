import crypto from 'node:crypto';
import { PaymentProvider } from './paymentProvider.js';

// v3 contract checked against actual Safepay sandbox on 2026-12-25:
// create 201, reporter 200, merchant passport 200 and /embedded/ hosted
// checkout rendered PKR 100.00. Legacy /order/v1/init returns 404.
export function createSafepayProvider({ apiKey, secretKey, webhookSecret, sandbox = true }) {
  if (!apiKey || !secretKey) throw new Error('Safepay credentials are not configured.');
  const environment = sandbox ? 'sandbox' : 'production';
  const base = sandbox ? 'https://sandbox.api.getsafepay.com' : 'https://api.getsafepay.com';
  const checkoutBase = sandbox ? 'https://sandbox.api.getsafepay.com/embedded/' : 'https://getsafepay.com/embedded/';
  const headers = { 'Content-Type': 'application/json', 'X-SFPY-MERCHANT-SECRET': secretKey };
  const request = async (path, body) => {
    const response = await fetch(base + path, { headers, ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Safepay request failed (' + response.status + ').');
    return response.json();
  };
  const trackerId = (value) => typeof value === 'string' && /^track_[a-zA-Z0-9-]+$/.test(value);
  const minor = (amount) => Math.round(amount * 100);
  const orderId = (t) => { const value = t?.metadata?.order_id ?? t?.metadata?.data?.order_id; return typeof value === 'object' ? value?.value : value; };
  const merchant = (t) => typeof t?.client === 'object' ? t.client.api_key : t?.client;
  const matches = (t, { providerOrderId, orderRef, amount, currency }) => (
    trackerId(t?.token) && t.token === providerOrderId && merchant(t) === apiKey &&
    t.environment === environment && t.mode === 'payment' && orderId(t) === orderRef &&
    Number.isFinite(amount) && t.purchase_totals?.base_amount?.amount === minor(amount) &&
    t.purchase_totals?.base_amount?.currency === currency
  );
  return new (class SafepayProvider extends PaymentProvider {
    get name() { return 'safepay'; }
    async createCheckoutSession({ orderRef, amount, currency, returnUrl, cancelUrl }) {
      if (!Number.isFinite(amount) || amount <= 0 || currency !== 'PKR') throw new Error('Invalid Safepay checkout amount.');
      const data = await request('/order/payments/v3/', {
        merchant_api_key: apiKey, amount: minor(amount), currency, intent: 'CYBERSOURCE', mode: 'payment', entry_mode: 'raw',
        metadata: { source: 'explore-pakistan', order_id: orderRef },
      });
      const t = data?.data?.tracker;
      if (!matches(t, { providerOrderId: t?.token, orderRef, amount, currency })) throw new Error('Safepay returned an inconsistent checkout tracker.');
      const auth = await request('/client/passport/v1/token', {});
      if (typeof auth?.data !== 'string' || !auth.data) throw new Error('Safepay did not return a checkout passport.');
      const url = new URL(checkoutBase);
      url.search = new URLSearchParams({ environment, tbt: auth.data, tracker: t.token, source: 'hosted', order_id: orderRef, redirect_url: returnUrl, cancel_url: cancelUrl });
      return { checkoutUrl: url.toString(), method: 'GET', providerOrderId: t.token };
    }
    async verifyPayment(expected) {
      if (!trackerId(expected.providerOrderId)) return { status: 'pending', providerTransactionId: null, raw: { reason: 'invalid tracker' } };
      let t;
      try {
        const data = await request('/reporter/api/v1/payments/' + encodeURIComponent(expected.providerOrderId));
        t = data?.data?.tracker ?? data?.data;
      } catch { return { status: 'pending', providerTransactionId: null, raw: { reason: 'provider unavailable' } }; }
      if (!matches(t, expected)) return { status: 'pending', providerTransactionId: null, raw: { reason: 'verification mismatch' } };
      const status = t.state === 'TRACKER_ENDED' ? 'completed' : ['TRACKER_CANCELLED','TRACKER_ABANDONED'].includes(t.state) ? 'failed' : 'pending';
      return { status, providerTransactionId: status === 'completed' ? t.token : null, raw: { tracker: t.token, state: t.state, amount: t.purchase_totals.base_amount.amount, currency: t.purchase_totals.base_amount.currency } };
    }
    parseWebhookEvent(req) {
      if (!webhookSecret) throw new Error('Safepay webhook secret is missing.');
      const signature = req.headers?.['x-sfpy-signature'], body = req.body;
      if (typeof signature !== 'string' || !/^[a-fA-F0-9]{128}$/.test(signature) || !body?.data || typeof body.data !== 'object') throw new Error('Invalid webhook signature or payload.');
      // Safepay documented SHA-512 HMAC, SDK payload data serialization.
      const actual = Buffer.from(signature, 'hex');
      const matchesSignature = (payload) => crypto.timingSafeEqual(actual, crypto.createHmac('sha512', webhookSecret).update(payload).digest());
      // Verify either exact raw JSON bytes or the SDK data-object representation.
      const signedRawEnvelope = Buffer.isBuffer(req.rawBody) && matchesSignature(req.rawBody);
      const signedData = matchesSignature(JSON.stringify(body.data));
      if (!signedRawEnvelope && !signedData) throw new Error('Invalid webhook signature.');
      if (body.version !== '2.0.0' || body.merchant_api_key !== apiKey || !trackerId(body.data.tracker) ||
          !['payment.succeeded','payment.failed'].includes(body.type)) return { ignored: true };
      // Webhook merely triggers trusted reporter reconciliation, never activation.
      return { providerOrderId: body.data.tracker, providerTransactionId: null, status: 'pending', raw: { eventType: body.type, tracker: body.data.tracker, state: body.data.state } };
    }
  })();
}
