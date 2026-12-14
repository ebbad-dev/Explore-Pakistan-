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

export function supplierEnquiryReceivedEmail({ name, supplierName, enquiryId, statusUrl }) {
  return {
    subject: `We received your enquiry — ${supplierName}`,
    html: wrap('Enquiry received', `
      <p>Hi ${escapeHtml(name)},</p>
      <p>We've received your enquiry for <strong>${escapeHtml(supplierName)}</strong> (reference ${escapeHtml(enquiryId)}).</p>
      <p>This is <strong>not</strong> a confirmed booking. Explore Pakistan doesn't take bookings or payments on a supplier's behalf — we'll pass your enquiry along and keep you updated here.</p>
      <p><a href="${statusUrl}">View enquiry status</a></p>
    `),
    text: `Hi ${name}, we received your enquiry for ${supplierName} (ref ${enquiryId}). This is not a confirmed booking. Status: ${statusUrl}`,
  };
}

export function supplierEnquiryStatusEmail({ name, supplierName, enquiryId, status, statusUrl }) {
  return {
    subject: `Update on your enquiry — ${supplierName}`,
    html: wrap('Enquiry status updated', `
      <p>Hi ${escapeHtml(name)},</p>
      <p>Your enquiry for <strong>${escapeHtml(supplierName)}</strong> (reference ${escapeHtml(enquiryId)}) is now: <strong>${escapeHtml(status)}</strong>.</p>
      <p><a href="${statusUrl}">View details</a></p>
    `),
    text: `Hi ${name}, enquiry ${enquiryId} for ${supplierName} is now: ${status}. Details: ${statusUrl}`,
  };
}

// Sent only when an admin explicitly triggers it (see
// supplierEnquiry.controller.js's notifySupplierForEnquiry) — to the
// supplier's own sourced contact email, never auto-fired on enquiry
// creation. Deliberately plain and factual: it forwards what the
// traveller asked for and gives their own contact details back, and
// states clearly that Explore Pakistan is not booking or committing
// anything on either party's behalf.
export function supplierNotificationEmail({ supplierName, enquiryId, startDate, endDate, travelerCount, serviceRequirements, customerContact }) {
  return {
    subject: `A traveller enquiry via Explore Pakistan — ${supplierName}`,
    html: wrap('Traveller enquiry', `
      <p>Hello,</p>
      <p>A traveller used Explore Pakistan's directory to express interest in <strong>${escapeHtml(supplierName)}</strong> (reference ${escapeHtml(enquiryId)}).</p>
      <ul>
        <li>Dates: ${escapeHtml(startDate)} – ${escapeHtml(endDate)}</li>
        <li>Travellers: ${escapeHtml(String(travelerCount))}</li>
        <li>What they're looking for: ${escapeHtml(serviceRequirements)}</li>
        <li>Their contact: ${escapeHtml(customerContact)}</li>
      </ul>
      <p>This is not a booking or a commitment of any kind — Explore Pakistan does not take bookings or payments on your behalf. If you're interested, please contact the traveller directly using the details above.</p>
    `),
    text: `Traveller enquiry via Explore Pakistan (ref ${enquiryId}) for ${supplierName}. Dates: ${startDate}-${endDate}. Travellers: ${travelerCount}. Needs: ${serviceRequirements}. Contact them at: ${customerContact}. This is not a booking or commitment.`,
  };
}

export function membershipActivatedEmail({ name, planId, expiresAt, membershipUrl }) {
  const expiresLabel = new Date(expiresAt).toISOString().slice(0, 10);
  return {
    subject: `Your ${planId} membership is active`,
    html: wrap('Membership activated', `
      <p>Hi ${escapeHtml(name)},</p>
      <p>Your <strong>${escapeHtml(planId)}</strong> membership is now active, through <strong>${escapeHtml(expiresLabel)}</strong>.</p>
      <p><a href="${membershipUrl}">View your membership</a></p>
    `),
    text: `Hi ${name}, your ${planId} membership is now active through ${expiresLabel}. Details: ${membershipUrl}`,
  };
}

export function membershipRefundedEmail({ name, planId }) {
  return {
    subject: 'Your membership payment was refunded',
    html: wrap('Membership refunded', `
      <p>Hi ${escapeHtml(name)},</p>
      <p>Your payment for the <strong>${escapeHtml(planId)}</strong> membership was refunded, and your plan has reverted to the free Explorer tier.</p>
    `),
    text: `Hi ${name}, your ${planId} membership payment was refunded and your plan has reverted to Explorer.`,
  };
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
