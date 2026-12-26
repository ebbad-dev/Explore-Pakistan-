import '../../config/env.js';
import { EmailDeliveryError } from './emailProvider.js';
import { createMockProvider } from './mockProvider.js';
import { createResendProvider } from './resendProvider.js';
import * as templates from './templates.js';

// Mock delivery is development/test only.
export function emailConfiguration(values = process.env) {
  const key = Boolean(values.EMAIL_PROVIDER_API_KEY?.trim());
  const from = Boolean(values.EMAIL_FROM?.trim());
  if (key && from) return { provider: 'resend', configured: true };
  if (key || from || values.NODE_ENV === 'production') return { provider: 'unavailable', configured: false };
  return { provider: 'mock', configured: false };
}

let provider;
export function getEmailProvider() {
  if (!provider) {
    const config = emailConfiguration();
    if (config.provider === 'resend') provider = createResendProvider({ apiKey: process.env.EMAIL_PROVIDER_API_KEY.trim(), fromAddress: process.env.EMAIL_FROM.trim() });
    else if (config.provider === 'mock') provider = createMockProvider();
    else provider = { name: 'unavailable', async sendEmail() { throw new EmailDeliveryError('Email delivery is not configured.'); } };
  }
  return provider;
}

// Test-only hook to reset the cached provider between test files.
export function _resetEmailProviderForTests() {
  provider = undefined;
}

// Reserved endings that can never receive mail (the demo accounts use one); sending to them only harms the sender's standing.
const UNDELIVERABLE = /\.(example|invalid|test|localhost)$/i;

async function send(message) {
  const provider = getEmailProvider();
  if (provider.name === 'resend' && UNDELIVERABLE.test(String(message.to))) return { skipped: true };
  return provider.sendEmail(message);
}

export const emailService = {
  sendVerificationEmail: ({ to, name, verifyUrl }) => send({ to, ...templates.verificationEmail({ name, verifyUrl }) }),
  sendPasswordResetEmail: ({ to, name, resetUrl }) => send({ to, ...templates.passwordResetEmail({ name, resetUrl }) }),
  sendBookingConfirmationEmail: ({ to, name, packageTitle, bookingId, statusUrl }) =>
    send({ to, ...templates.bookingConfirmationEmail({ name, packageTitle, bookingId, statusUrl }) }),
  sendBookingStatusEmail: ({ to, name, packageTitle, bookingId, status, statusUrl }) =>
    send({ to, ...templates.bookingStatusEmail({ name, packageTitle, bookingId, status, statusUrl }) }),
  sendSupplierEnquiryReceivedEmail: ({ to, name, supplierName, enquiryId, statusUrl }) =>
    send({ to, ...templates.supplierEnquiryReceivedEmail({ name, supplierName, enquiryId, statusUrl }) }),
  sendSupplierEnquiryStatusEmail: ({ to, name, supplierName, enquiryId, status, statusUrl }) =>
    send({ to, ...templates.supplierEnquiryStatusEmail({ name, supplierName, enquiryId, status, statusUrl }) }),
  sendSupplierNotificationEmail: ({ to, supplierName, enquiryId, startDate, endDate, travelerCount, serviceRequirements, customerContact }) =>
    send({ to, ...templates.supplierNotificationEmail({ supplierName, enquiryId, startDate, endDate, travelerCount, serviceRequirements, customerContact }) }),
  sendMembershipActivatedEmail: ({ to, name, planId, expiresAt, membershipUrl }) =>
    send({ to, ...templates.membershipActivatedEmail({ name, planId, expiresAt, membershipUrl }) }),
  sendMembershipRefundedEmail: ({ to, name, planId }) =>
    send({ to, ...templates.membershipRefundedEmail({ name, planId }) }),
};
