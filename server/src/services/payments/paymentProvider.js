// The contract every payment provider adapter implements.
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
