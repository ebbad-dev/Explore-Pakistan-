// The contract every payment provider adapter implements. Mirrors
// server/src/services/email/ (emailProvider.js's interface, mockProvider/
// resendProvider as implementations, index.js as the selector) — the rest
// of this codebase never imports a concrete provider directly, only this
// shape, so swapping which real gateway is active never touches the
// membership checkout/webhook logic.
//
// name: string — a short identifier ('payfast', 'safepay', 'mock'),
//   matched against Payment.provider.
//
// createCheckoutSession({ orderRef, amount, currency, planName, customerName,
//   customerEmail, returnUrl, cancelUrl }) => Promise<{
//     checkoutUrl: string,
//     method: 'GET' | 'POST',
//     formFields?: Record<string, string>, // present only when method === 'POST'
//     providerOrderId?: string,
//   }>
//   Starts a new checkout session with the provider and returns enough
//   information for the frontend to send the browser there — either a
//   plain redirect (GET) or an auto-submitting form post (POST), which is
//   how several Pakistani gateways' hosted checkout pages are reached.
//   Must never fabricate a "success" here — this only ever describes
//   where to send the browser next, never a completed payment.
//
// verifyPayment({ providerOrderId, providerTransactionId }) =>
//   Promise<{ status: 'completed' | 'failed' | 'pending', providerTransactionId, raw }>
//   A server-to-server status check against the provider's own API —
//   the only thing allowed to mark a Payment 'completed'. A provider
//   adapter that only supports webhook-reported status may implement
//   this as a thin pass-through once the webhook has already recorded a
//   transaction id, but it must still re-query the provider rather than
//   trusting its own previously-stored value, wherever the provider's
//   API makes that possible.
//
// parseWebhookEvent(req) => { providerOrderId, providerTransactionId, status, raw }
//   Validates the inbound webhook/ITN request's authenticity (signature,
//   source, or whatever the provider actually offers) and normalizes it.
//   Must throw if the request doesn't verify — a webhook handler that
//   can't prove who sent it must never be treated as a real status
//   update.
export class PaymentProvider {
  // eslint-disable-next-line class-methods-use-this
  get name() { throw new Error('not implemented'); }

  // eslint-disable-next-line no-unused-vars, class-methods-use-this
  async createCheckoutSession(_args) { throw new Error('not implemented'); }

  // eslint-disable-next-line no-unused-vars, class-methods-use-this
  async verifyPayment(_args) { throw new Error('not implemented'); }

  // eslint-disable-next-line no-unused-vars, class-methods-use-this
  parseWebhookEvent(_req) { throw new Error('not implemented'); }
}
