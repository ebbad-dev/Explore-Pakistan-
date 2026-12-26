// AI concierge provider abstraction.

// `category` is for internal diagnostics/logging only so a provider failure can be told apart from a missing-config one
export const CONCIERGE_ERROR_CATEGORIES = [
  'unconfigured', 'auth', 'quota', 'rate_limited', 'timeout',
  'unavailable', 'network', 'empty_response', 'invalid_response', 'aborted', 'unknown',
];

export class ConciergeProviderError extends Error {
  constructor(message, { status = 503, category = 'unknown', cause, providerStatus = null, providerCode = null } = {}) {
    super(message);
    this.name = 'ConciergeProviderError';
    this.status = status;
    this.category = category;
    this.providerStatus = providerStatus;
    this.providerCode = providerCode;
    this.cause = cause;
  }
}
