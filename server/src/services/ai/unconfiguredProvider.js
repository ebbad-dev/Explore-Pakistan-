import { ConciergeProviderError } from './aiProvider.js';

// Selected whenever GROQ_API_KEY is absent. Lets every other API in this
// application keep working normally while the concierge endpoint fails
// loudly and honestly — never faking an assistant reply — mirrors
// src/services/images/unconfiguredProvider.js exactly.
export function createUnconfiguredProvider() {
  return {
    name: 'unconfigured',
    async generateReply() {
      throw new ConciergeProviderError(
        'The travel assistant is not configured on this server.',
        { status: 503, category: 'unconfigured' },
      );
    },
  };
}
