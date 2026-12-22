# Database-backed stories and transactional email

Public stories are hydrated from the published /api/v1/stories catalog alongside destinations and packages. The bundled content remains an initial migration/test fixture; it is not a runtime fallback after an empty catalog or an API failure. Admin publication and changes appear on the next route hydration; draft and deleted records cannot be resurrected by the frontend.

Run the existing seed command against an explicitly selected **development or test** database to import missing stories. Routine seeding preserves existing editorial changes and publication state, including withdrawn stories. To explicitly replace seed-derived editorial fields, use migrateStories.js --overwrite-existing; this still preserves publication and featured flags. Prefer unpublishing seed stories to deleting them, since deliberate re-seeding can insert missing slugs.

Email uses the existing Resend API integration, not SMTP. Configure both EMAIL_PROVIDER_API_KEY and EMAIL_FROM in the backend environment. EMAIL_FROM must be verified with the provider. Development/test without both values uses an in-memory mock only when both are absent; incomplete configuration and missing production credentials fail closed. Account registration rejects unavailable email configuration; provider delivery errors are handled without exposing account existence in password reset/resend responses.

Provider acceptance is not proof of inbox delivery. Verify a real recipient using provider credentials in a separately authorized smoke test; do not send live email from test suites. No production database, credentials or provider requests are needed to run the isolated regression.

The readiness endpoint now actively pings MongoDB with a two-second driver deadline after checking the connection state. Liveness remains independent of the database. The account UI acknowledges a verification/reset request without claiming inbox delivery. Restart the backend after changing provider environment variables.
