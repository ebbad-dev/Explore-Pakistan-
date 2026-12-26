// Development/test provider.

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
