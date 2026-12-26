// Email provider abstraction.

// @typedef {Object} EmailMessage @property {string} to @property {string} subject @property {string} html @property

export class EmailDeliveryError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.cause = cause;
  }
}
