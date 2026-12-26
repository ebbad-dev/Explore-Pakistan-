import { ConciergeProviderError } from './aiProvider.js';

// Selected whenever GROQ_API_KEY is absent.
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
