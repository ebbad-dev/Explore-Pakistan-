// Development/test provider. Never contacts a real network. Records every
// message it was asked to send so tests can assert on content, and logs a
// clearly-labelled line so a developer running locally without Resend
// credentials can see verification/reset links in their terminal.

export function createMockProvider() {
  const sent = [];
  return {
    name: 'mock',
    async sendEmail(message) {
      const record = { id: `mock-${sent.length + 1}`, provider: 'mock', ...message, sentAt: new Date().toISOString() };
      sent.push(record);
      console.log(`[email:mock] to=${message.to} subject="${message.subject}"`);
      return { id: record.id, provider: 'mock' };
    },
    // Test/dev-only inspection API — not part of the EmailProvider contract.
    _sent: sent,
    _reset() {
      sent.length = 0;
    },
  };
}
