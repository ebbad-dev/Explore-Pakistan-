# Database-backed stories and transactional email

Public stories are hydrated from the published /api/v1/stories catalog alongside destinations and packages. The bundled content remains an initial migration/test fixture; it is not a runtime fallback after an empty catalog or an API failure. Admin publication and changes appear on the next route hydration; draft and deleted records cannot be resurrected by the frontend.

Run the existing seed command against an explicitly selected **development or test** database to import missing stories. Routine seeding preserves existing editorial changes and publication state, including withdrawn stories. To explicitly replace seed-derived editorial fields, use migrateStories.js --overwrite-existing; this still preserves publication and featured flags. Prefer unpublishing seed stories to deleting them, since deliberate re-seeding can insert missing slugs.

Email uses the existing Resend API integration, not SMTP. Configure both EMAIL_PROVIDER_API_KEY and EMAIL_FROM in the backend environment. EMAIL_FROM must be verified with the provider. Development/test without both values uses an in-memory mock only when both are absent; incomplete configuration and missing production credentials fail closed. Account registration rejects unavailable email configuration; provider delivery errors are handled without exposing account existence in password reset/resend responses.

Provider acceptance is not proof of inbox delivery. Verify a real recipient using provider credentials in a separately authorized smoke test; do not send live email from test suites. No production database, credentials or provider requests are needed to run the isolated regression.

The readiness endpoint now actively pings MongoDB with a two-second driver deadline after checking the connection state. Liveness remains independent of the database. The account UI acknowledges a verification/reset request without claiming inbox delivery. Restart the backend after changing provider environment variables.

## Literal search (B1)

All `$regex` searches built from user input (public and admin packages and suppliers, admin users, booking requests, supplier enquiries and payments, and the concierge package tool) pass the input through `server/src/utils/escapeRegex.js`. Input is matched as a case-insensitive literal substring, so queries that relied on wildcard or regex syntax no longer do. `$text` searches (destinations, stories, concierge destination tool) are unchanged. Escaping does not make substring search indexed; it still scans.

## Supplier notification (B1)

`POST /api/v1/admin/supplier-enquiries/:id/notify-supplier` remains a manual admin action and sends at most once per enquiry.

- 409, nothing sent: the enquiry is closed or cancelled, the supplier has no sourced email, the supplier was already notified, or an earlier attempt is in progress or unconfirmed.
- 503, nothing sent: email is not configured. No claim is taken.
- Otherwise an atomic `supplierNotificationClaim` is stored before the provider is called. When the provider accepts, the entry is added to `supplierNotifications` and the claim is removed. Acceptance is not proof of delivery.
- 500: the send failed, timed out, or was accepted but could not be recorded. The claim stays and resending is refused, because the supplier may already have the message. Nothing is added to `supplierNotifications`; a `supplierEnquiry.notify-supplier-unconfirmed` audit entry is written.

The claim is visible in admin enquiry responses and never in customer responses.

### Recovering an unconfirmed attempt

There is no API or UI for this. First check that no send is still in flight, then check the email provider's own records for the message (recipient, enquiry reference, `claimedAt`). A database operator then makes one of these changes and notes it on the enquiry:

- The provider accepted it: add the matching `supplierNotifications` entry (`sentTo`, `sentAt`, `sentByAdminId`) and unset `supplierNotificationClaim`.
- It is certain the provider never accepted it: unset `supplierNotificationClaim`, then notify again from the admin action.
- It cannot be determined: leave the claim in place and contact the supplier another way if needed.

A process that stops mid-send leaves the same claim and is recovered the same way.

### Limitations

- Every send failure is treated as ambiguous, including ones the provider may have rejected outright.
- A status change to closed or cancelled after the claim is taken does not stop a send already in progress.
- Enquiries with a recorded notification cannot be re-notified, even if the supplier's address has since changed.
- Attempts that failed before this change left no claim, so they can still be sent once.
