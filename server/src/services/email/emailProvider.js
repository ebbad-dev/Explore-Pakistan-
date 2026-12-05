// Email provider abstraction. Nothing outside this folder should import the
// Resend SDK directly — callers depend only on sendEmail(), so swapping or
// mocking the provider never touches auth/booking/notification code.
//
// Contract: sendEmail(message) -> Promise<{ id: string, provider: string }>
// Throws on failure. Never resolves "success" for a send that didn't happen.

/**
 * @typedef {Object} EmailMessage
 * @property {string} to
 * @property {string} subject
 * @property {string} html
 * @property {string} [text]
 */

export class EmailDeliveryError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.cause = cause;
  }
}
