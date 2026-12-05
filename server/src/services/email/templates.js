// Plain, dependency-free HTML templates for the four required transactional
// emails (brief §5/§10/§14). Kept deliberately simple — no MJML/React-email
// build step — since content, not visual polish, is what matters here.

const wrap = (title, bodyHtml) => `<!doctype html>
<html>
  <body style="font-family: system-ui, sans-serif; color:#101B20; max-width: 480px; margin: 0 auto;">
    <h2 style="margin-bottom: 4px;">${title}</h2>
    ${bodyHtml}
    <p style="color:#6b7a7d; font-size: 12px; margin-top: 32px;">Explore Pakistan</p>
  </body>
</html>`;

export function verificationEmail({ name, verifyUrl }) {
  return {
    subject: 'Verify your Explore Pakistan account',
    html: wrap('Confirm your email', `
      <p>Hi ${escapeHtml(name)},</p>
      <p>Click the link below to verify your email address and activate your account.</p>
      <p><a href="${verifyUrl}">Verify my email</a></p>
      <p>If you didn't create this account, you can ignore this message.</p>
    `),
    text: `Hi ${name}, verify your email: ${verifyUrl}`,
  };
}

export function passwordResetEmail({ name, resetUrl }) {
  return {
    subject: 'Reset your Explore Pakistan password',
    html: wrap('Reset your password', `
      <p>Hi ${escapeHtml(name)},</p>
      <p>We received a request to reset your password. This link expires soon and can only be used once.</p>
      <p><a href="${resetUrl}">Reset my password</a></p>
      <p>If you didn't request this, you can ignore this message — your password won't change.</p>
    `),
    text: `Hi ${name}, reset your password: ${resetUrl}`,
  };
}

export function bookingConfirmationEmail({ name, packageTitle, bookingId, statusUrl }) {
  return {
    subject: `We received your booking inquiry — ${packageTitle}`,
    html: wrap('Booking inquiry received', `
      <p>Hi ${escapeHtml(name)},</p>
      <p>We've received your inquiry for <strong>${escapeHtml(packageTitle)}</strong> (reference ${escapeHtml(bookingId)}).</p>
      <p>This is <strong>not</strong> a confirmed reservation. We'll review it and update the status; you can check progress any time.</p>
      <p><a href="${statusUrl}">View booking status</a></p>
    `),
    text: `Hi ${name}, we received your inquiry for ${packageTitle} (ref ${bookingId}). This is not a confirmed reservation. Status: ${statusUrl}`,
  };
}

export function bookingStatusEmail({ name, packageTitle, bookingId, status, statusUrl }) {
  return {
    subject: `Update on your booking inquiry — ${packageTitle}`,
    html: wrap('Booking status updated', `
      <p>Hi ${escapeHtml(name)},</p>
      <p>Your inquiry for <strong>${escapeHtml(packageTitle)}</strong> (reference ${escapeHtml(bookingId)}) is now: <strong>${escapeHtml(status)}</strong>.</p>
      <p><a href="${statusUrl}">View details</a></p>
    `),
    text: `Hi ${name}, booking ${bookingId} for ${packageTitle} is now: ${status}. Details: ${statusUrl}`,
  };
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
