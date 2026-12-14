import { env } from '../../config/env.js';
import { createMockProvider } from './mockProvider.js';
import { createResendProvider } from './resendProvider.js';
import * as templates from './templates.js';

// Selects the real Resend provider only when both an API key and a verified
// "from" address are configured; otherwise falls back to the mock provider
// so local development and tests never need real credentials, and never
// silently pretend an email was sent by a provider that isn't configured.
let provider;
export function getEmailProvider() {
  if (!provider) {
    provider = (process.env.EMAIL_PROVIDER_API_KEY && process.env.EMAIL_FROM)
      ? createResendProvider({ apiKey: process.env.EMAIL_PROVIDER_API_KEY, fromAddress: process.env.EMAIL_FROM })
      : createMockProvider();
    if (provider.name === 'mock' && env.isProduction) {
      console.warn('[email] WARNING: running in production with the mock email provider — no real emails will be sent.');
    }
  }
  return provider;
}

// Test-only hook to reset the cached provider between test files.
export function _resetEmailProviderForTests() {
  provider = undefined;
}

async function send(message) {
  return getEmailProvider().sendEmail(message);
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
