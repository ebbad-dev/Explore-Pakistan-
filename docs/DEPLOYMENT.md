# Deployment

This document is a reference for operating Explore Pakistan — the required
environment variables, the intended hosting shape, and the operational steps around a
schema-affecting change. **No deployment or remote push has been performed by any
automated work in this repository** — see `docs/IMPLEMENTATION_PROGRESS.md` for the
explicit per-phase confirmation of that. This file documents what *would* be required,
for whoever actually deploys.

## Intended hosting shape

- **Frontend**: a static build (`npm run build` → `dist/`) served by Netlify, per
  `netlify.toml` and `public/_redirects` (SPA fallback rule) already in the repo.
- **Backend**: a Node.js/Express process, assumed to run on Render (see
  `docs/PROJECT_AUDIT.md` and `docs/AUTHENTICATION.md`), behind a reverse proxy —
  `app.set('trust proxy', 1)` is already set for this (`server/src/app.js`).
- **Database**: MongoDB, verified locally against both `mongodb-memory-server` (tests)
  and real Docker Desktop MongoDB (see `docs/IMPLEMENTATION_PROGRESS.md`'s Docker
  verification sections); a production deployment would point `MONGODB_URI` at a real
  MongoDB Atlas (or equivalent) cluster.
- **Image storage**: Cloudinary, optional — see below.
- **Email**: Resend, optional — falls back to a mock provider that never contacts a
  real network (`server/src/services/email/`); see `docs/AUTHENTICATION.md`.

The frontend and backend being on different registrable domains (Netlify + Render) is a
**still-open deployment decision**, not resolved by this or any prior phase — see
`docs/SECURITY.md`'s "Known limitations" and `docs/AUTHENTICATION.md`'s "Cookie and
domain assumptions" for what that affects (session/CSRF cookies) and why local
development is unaffected.

## Environment variables (`server/.env`, copy from `server/.env.example`)

| Variable | Required? | Purpose |
|---|---|---|
| `PORT` | no (defaults `4000`) | |
| `NODE_ENV` | no (defaults `development`) | `production` enables stricter cookie settings (`secure`, `__Host-` prefix) and disables the mock email-provider warning being silent. |
| `MONGODB_URI` | effectively yes for any data route | Without it, `/health/live` still works but `/health/ready` reports `503` and every data route fails. |
| `FRONTEND_ORIGINS` | yes | Comma-separated exact origins (scheme included) allowed to call the API with credentials. Must match the deployed frontend domain(s) exactly. |
| `SESSION_SECRET` | **yes — the server refuses to start without it** | Generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. No insecure default exists. |
| `APP_PUBLIC_URL` | no (defaults `http://localhost:5173`) | Used in emailed links (verification, password reset). |
| `API_PUBLIC_URL` | no (defaults `http://localhost:4000`) | |
| `EMAIL_PROVIDER_API_KEY` / `EMAIL_FROM` | no | Both required together to use the real Resend provider; otherwise the mock provider is used (logs links to the console instead of sending real email — fine for local dev, **not** fine for an unnoticed production deployment, which is why a warning is logged if the mock provider is active in `NODE_ENV=production`). |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | no — all three or none | **New in Phase 7.** Required together for admin image uploads (`POST /admin/images`) to work. Without them, upload requests fail with a clear `503` rather than a faked success; every other admin feature, including the local WebP images and manually-pasted image URLs, is unaffected. A warning is logged if they're absent in `NODE_ENV=production`. |

`server/.env` is git-ignored (verified via `git check-ignore -v server/.env`) and must
never be committed; `server/.env.example` is the template that *is* committed, with
every value blank.

## Database migrations / seeding

- `server/src/scripts/seed.js` — idempotent destination/package seed from the original
  `src/data/*.js` files (Phase 2). Running it again reports inserted/updated/unchanged
  rather than re-inserting duplicates.
- `server/src/scripts/migrateStories.js` — idempotent story migration from
  `src/data/stories.js` (Phase 7). Same inserted/updated/unchanged reporting; safe to
  re-run.
- `server/src/scripts/createAdmin.js` — the only way to create an administrator
  account; run directly against the target database with the desired email/password.

**Before running any of these against a database that holds real data**, take a backup
first, and test the exact command against a local/staging copy of that database — none
of these scripts delete existing destination/package/story records, but "idempotent"
is not a substitute for a backup before a schema-affecting change.

## Admin permissions

Creating an administrator account is **only** possible via `createAdmin.js`, run with
direct database access — there is no public registration endpoint, and no admin-facing
UI lets one administrator promote another account to `admin`. See
`docs/ADMIN_DASHBOARD.md` and `docs/SECURITY.md` for the full set of server-side checks
around what an administrator can and cannot do to another account.

## Before any real deployment

1. Run the full test suite (`npm test` in both `server/` and the repo root) against a
   database that is not production.
2. Run a production build (`npm run build`) and verify it serves correctly.
3. Resolve the frontend/backend cookie-domain question above if sessions need to work
   across genuinely different registrable domains.
4. Set every environment variable above appropriately for the target environment —
   especially `SESSION_SECRET` (unique, never reused from development) and
   `FRONTEND_ORIGINS` (exact match to the deployed frontend's origin).
5. Confirm `NODE_ENV=production` is actually set, so cookie security settings and the
   mock-provider warnings take effect.
