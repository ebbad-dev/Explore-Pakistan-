import { EmailDeliveryError } from './emailProvider.js';

// Real Resend-backed provider. Lazily imports the Resend SDK so this file can
// exist (and be unit-tested in shape) even before the `resend` package or an
// API key are present — it will only actually be constructed once
// EMAIL_PROVIDER_API_KEY is configured, during the authentication phase.
export function createResendProvider({ apiKey, fromAddress, transport }) {
  if (!apiKey) {
    throw new Error('createResendProvider requires an API key');
  }
  if (!fromAddress) {
    throw new Error('createResendProvider requires a verified "from" address');
  }

  let client = transport;
  async function getClient() {
    if (!client) {
      const { Resend } = await import('resend');
      client = new Resend(apiKey);
    }
    return client;
  }

  return {
    name: 'resend',
    /** @param {import('./emailProvider.js').EmailMessage} message */
    async sendEmail(message) {
      const resend = await getClient();
      const { data, error } = await resend.emails.send({
        from: fromAddress,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      });
      if (error || typeof data?.id !== 'string' || !data.id) {
        throw new EmailDeliveryError('Email provider did not accept the message.');
      }
      return { id: data.id, provider: 'resend' };
    },
  };
}
