import crypto from 'node:crypto';
import { PaymentProvider } from './paymentProvider.js';

// Development/test-only provider.
export function createMockProvider() {
  // Keyed by orderRef so a test can simulate a webhook for a session it just created
  const sessions = new Map();

  return new (class MockProvider extends PaymentProvider {
    // eslint-disable-next-line class-methods-use-this
    get name() { return 'mock'; }

    // eslint-disable-next-line class-methods-use-this
    async createCheckoutSession({ orderRef, amount, currency }) {
      const providerOrderId = `mock_${crypto.randomBytes(8).toString('hex')}`;
      sessions.set(orderRef, { providerOrderId, amount, currency, status: 'pending' });
      return {
        checkoutUrl: `https://mock-payments.invalid/checkout/${providerOrderId}`,
        method: 'GET',
        providerOrderId,
      };
    }

    // eslint-disable-next-line class-methods-use-this
    async verifyPayment({ providerOrderId }) {
      for (const session of sessions.values()) {
        if (session.providerOrderId === providerOrderId) {
          return { status: session.status, providerTransactionId: session.providerTransactionId || null, raw: { ...session } };
        }
      }
      return { status: 'pending', providerTransactionId: null, raw: null };
    }

    // eslint-disable-next-line class-methods-use-this
    parseWebhookEvent(req) {
      const { orderRef, outcome } = req.body || {};
      const session = sessions.get(orderRef);
      if (!session) throw new Error('Unknown mock order reference.');
      const providerTransactionId = `mocktxn_${crypto.randomBytes(6).toString('hex')}`;
      session.status = outcome === 'fail' ? 'failed' : 'completed';
      session.providerTransactionId = providerTransactionId;
      return {
        providerOrderId: session.providerOrderId,
        providerTransactionId,
        status: session.status,
        raw: req.body,
      };
    }

    // Test-only hook: lets a test drive a specific session to a known state without going through parseWebhookEvent's req
    _setOutcomeForTests(orderRef, outcome) {
      const session = sessions.get(orderRef);
      if (session) session.status = outcome;
    }
  })();
}
