import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getEmailProvider, _resetEmailProviderForTests, emailService } from '../src/services/email/index.js';

describe('email service', () => {
  beforeEach(() => {
    delete process.env.EMAIL_PROVIDER_API_KEY;
    delete process.env.EMAIL_FROM;
    _resetEmailProviderForTests();
  });
  afterEach(() => _resetEmailProviderForTests());

  it('falls back to the mock provider when no Resend credentials are configured', () => {
    expect(getEmailProvider().name).toBe('mock');
  });

  it('sends a verification email through the configured provider', async () => {
    const result = await emailService.sendVerificationEmail({
      to: 'traveler@example.com',
      name: 'Amina',
      verifyUrl: 'https://explore-pakistans.netlify.app/verify?token=abc',
    });
    expect(result.provider).toBe('mock');
    const sent = getEmailProvider()._sent;
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('traveler@example.com');
    expect(sent[0].subject).toMatch(/verify/i);
    expect(sent[0].html).toContain('abc');
  });

  it('sends a password reset email with the reset link included', async () => {
    await emailService.sendPasswordResetEmail({
      to: 'traveler@example.com',
      name: 'Amina',
      resetUrl: 'https://explore-pakistans.netlify.app/reset?token=xyz',
    });
    const sent = getEmailProvider()._sent;
    expect(sent[0].html).toContain('xyz');
  });

  it('sends a booking confirmation email that does not claim a confirmed reservation', async () => {
    await emailService.sendBookingConfirmationEmail({
      to: 'traveler@example.com',
      name: 'Amina',
      packageTitle: 'Hunza Valley tour',
      bookingId: 'bk_123',
      statusUrl: 'https://explore-pakistans.netlify.app/account/bookings/bk_123',
    });
    const sent = getEmailProvider()._sent;
    expect(sent[0].html).toMatch(/not.*confirmed reservation/i);
    expect(sent[0].html).toContain('bk_123');
  });

  it('sends a booking status update email reflecting the new status', async () => {
    await emailService.sendBookingStatusEmail({
      to: 'traveler@example.com',
      name: 'Amina',
      packageTitle: 'Hunza Valley tour',
      bookingId: 'bk_123',
      status: 'confirmed',
      statusUrl: 'https://explore-pakistans.netlify.app/account/bookings/bk_123',
    });
    const sent = getEmailProvider()._sent;
    expect(sent[0].html).toContain('confirmed');
  });

  it('escapes HTML in user-supplied fields to prevent injection into the email body', async () => {
    await emailService.sendVerificationEmail({
      to: 'traveler@example.com',
      name: '<script>alert(1)</script>',
      verifyUrl: 'https://explore-pakistans.netlify.app/verify?token=abc',
    });
    const sent = getEmailProvider()._sent;
    expect(sent[0].html).not.toContain('<script>');
  });
});
