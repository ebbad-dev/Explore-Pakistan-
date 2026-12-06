# Authentication

## Existing (fake) authentication — inspected before any Phase 5 code was written

The current "sign in" / "create profile" flow in `src/main.jsx` is **not authentication
at all** — it is a per-browser profile editor with no server involvement:

- `AuthForms` (main.jsx, `function AuthForms()`) collects name/email/password, but:
  - **"Sign in" never checks the password.** It only compares the typed email against
    `profile.email` already sitting in this browser's `localStorage` (`if (mode ===
    'signin' && !err.email && form.email !== profile.email) err.email = 'No profile...'`).
    If the email matches, it signs in — the password field is validated for non-emptiness
    only, never checked against anything.
  - **"Create profile" never sends anything anywhere.** It just calls `setProfile({
    signedIn: true, name, email, membership: 'explorer', joinedAt })`, which
    `usePersistentState('profile', ...)` (src/hooks/usePersistentState.js) writes straight
    to `localStorage` under the key `explore-pakistan:profile`.
  - **"Forgot password" doesn't reset anything** — it shows a static message explaining
    passwords aren't stored on this device at all.
  - The UI itself says this plainly: *"Your profile is kept in this browser only.
    Passwords are never saved, and anyone using this browser can open the profile."*
- `AccountPage` (main.jsx) reads/writes the same `profile`/`preferences` local state —
  profile edits, membership selection, sign-out (`setProfile({ ...profile, signedIn:
  false })`) and "remove profile" (`setProfile(DEFAULT_PROFILE)`) are all pure
  `localStorage` mutations via `usePersistentState`.
- `src/utils/storage.js` provides the generic typed localStorage wrapper
  (`storage.read`/`storage.write`, prefix `explore-pakistan:`) that all of the above, and
  every other piece of app state (trips, favorites, visited, etc.), is built on. It has no
  concept of a server session and isn't being removed — Phase 5 only replaces what
  `profile`/`AuthForms` do, not the rest of the app's local-only state.
- There was, before this phase, **no `User` model, no session middleware, and no auth
  routes** on the backend — `server/src/app.js` only mounted `health`, `destinations`,
  and `packages`.
- The email service (`server/src/services/email/`) already existed with exactly the two
  templates Phase 5 needs (`verificationEmail`, `passwordResetEmail`) and a
  mock/Resend provider abstraction — built in Phase 1, unused until now.
- `server/src/config/env.js` already declared `sessionSecret` as a config value (also
  unused until now), defaulting to `''` — now hardened to be a required startup value
  (see "Session secret" below).

**Nothing in the existing implementation treats an `signedIn: true` localStorage profile
as a real identity** going forward: Phase 5 does not read, migrate, or trust that flag for
any server-side authorization decision. It is cosmetic client state until the real
frontend integration milestone replaces it.

## Migration plan

1. **Backend first, frontend untouched** until the API is tested end-to-end (milestones
   A–H below). `AuthForms`/`AccountPage` keep working exactly as before — on fake,
   client-only data — until the frontend integration milestone (I) swaps their submit
   handlers to call the real API and their state source to a real auth provider.
2. **No silent trust migration.** A browser with an existing `signedIn: true` localStorage
   profile is not treated as logged in once the real system ships; the user will need to
   register or log in for real. This is called out explicitly rather than attempting (or
   pretending to attempt) a transparent migration of fake accounts into real ones — there
   is no password to migrate, by construction.
3. **UI preserved.** The visual design of `AuthForms`/`AccountPage` (tabs, fields, layout,
   "continue as guest" link, profile dashboard cards) is kept; only what happens on submit
   changes — real HTTP calls instead of local state writes — plus new UI for verification/
   reset/change-password flows this fake version never had.
4. **Old code removed only after the replacement is tested**, per the brief: the fake
   sign-in/registration logic in `AuthForms` is deleted in milestone I, not before, and
   only once the backend auth routes have their own passing test suite.
5. **Local-only app state (trips, favorites, visited, preferences) is untouched.** None of
   it moves server-side in this phase — the brief explicitly excludes persistent
   trips/favourites (Phase 6) from Phase 5's scope.

## Session secret

`SESSION_SECRET` is now a required environment variable (`server/src/config/env.js`
throws at startup if it's missing) rather than defaulting to an empty string — an empty
secret would let `express-session` sign cookies with no real secret at all. A strong
secret is generated for local development with:

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

and stored only in `server/.env` (already git-ignored, never committed). Vitest injects
its own non-production placeholder (`server/vitest.config.js`'s `test.env`) so the test
suite doesn't need a real secret. **Production** must set its own independently-generated
`SESSION_SECRET` in the hosting platform's environment configuration (Render), never
reused from local development or committed anywhere.

## Cookie and domain assumptions

The frontend (Netlify) and backend (Render) are on different domains, which is the
condition `SameSite=Lax`/`Strict` cookies don't survive well for cross-site XHR/fetch —
cross-site `fetch`/`XMLHttpRequest` requests only attach cookies at all when `SameSite`
is `None` (and `Secure`), and even then third-party-cookie restrictions in some browsers
can still interfere. **This phase does not assume the current Netlify + Render domains
will reliably support session cookies in production** without one of:

- A same-site arrangement (API served from a subdomain of the same registrable domain as
  the frontend, e.g. `app.example.com` + `api.example.com`), or
- A reverse proxy on the frontend's own domain that forwards `/api/*` to the backend, so
  the browser sees same-origin requests.

Local development (`http://localhost:5173` + `http://localhost:4000`) is same-site (same
registrable domain, different port), so `SameSite=Lax` cookies work there without any
proxy. Production cookie configuration and this constraint are documented in
`docs/SECURITY.md`; resolving the Netlify/Render domain arrangement is a deployment
decision for later, not blocking this phase's local-dev-verified implementation.

---

## Implementation (Phase 5 complete)

Everything below describes what was actually built, in `server/src/modules/auth/`,
`server/src/modules/users/`, `server/src/middleware/{session,csrf,auth}.js`, and the
frontend's `src/services/api/auth.js` + `src/main.jsx` (`AppProvider`, `AuthForms`,
`AccountPage`, `VerifyEmailPage`, `ResetPasswordPage`).

### Session lifecycle

- **Storage**: `express-session` + `connect-mongo`, collection `sessions` in the same
  database, TTL matching the cookie's `maxAge` (7 days), `autoRemove: 'native'`. In
  non-production with no `MONGODB_URI`, falls back to express-session's in-memory store
  with a loud `console.warn` (mirrors the rest of the app's existing degraded-mode
  pattern); **throws at startup** if production has no `MONGODB_URI` — never silently
  runs production sessions in memory (`server/src/middleware/session.js`).
- **Cookie**: name `ep.sid`, `httpOnly`, `secure` in production only, `sameSite: 'lax'`,
  `path: '/'`, 7-day `maxAge`, `rolling: true` (every request pushes the expiry back out).
- **What's stored in the session**: only `userId` and `issuedAt` (a timestamp). Never the
  password, never a copy of the user document.
- **Login**: `req.session.regenerate()` first — issues a brand-new session id before
  setting `userId`/`issuedAt` — so a session id an attacker fixed before login (session
  fixation) is useless after the real user authenticates. The session is explicitly
  `.save()`d before the response is sent.
- **Logout**: `req.session.destroy()` + `res.clearCookie('ep.sid')`. Idempotent — logging
  out with no session, or twice, still returns `200`.
- **Session invalidation on password change**: there's no cheap way to find and purge
  every `connect-mongo` session row for a given user by id, so instead `User.
  passwordChangedAt` is set on both `resetPassword` and `changePassword`, and
  `authenticate()` rejects (`401`) any session whose `issuedAt` predates it. `resetPassword`
  has no "current session" concept (the request isn't authenticated at all) and so
  invalidates every session for that account; `changePassword` immediately refreshes its
  *own* session's `issuedAt` afterward so the session making the change isn't also logged
  out, while every other session for that account is.
- **Restoring a session on page load**: the frontend calls `GET /auth/me` once on mount
  (`AppProvider`'s `authStatus`/`authUser` state); a `401` there is treated as "guest", not
  an error.

### CSRF protection

Session cookies make the app vulnerable to CSRF, so every state-changing auth/user route
is protected with `csrf-csrf`'s double-submit pattern
(`server/src/middleware/csrf.js`):

- `GET /auth/csrf-token` issues a token bound to the current session id
  (`getSessionIdentifier: (req) => req.sessionID`) and sets a matching `ep.csrf` cookie
  (`__Host-ep.csrf` in production).
- Every mutating route requires that token echoed back in an `x-csrf-token` header;
  `doubleCsrfProtection` rejects a missing/mismatched one with `403`.
- Because login/logout regenerate the session id, a token fetched before one of those
  calls is bound to a session id that's about to change. The frontend (`src/services/api/
  auth.js`) sidesteps this entirely by fetching a **fresh** CSRF token immediately before
  every mutating call, rather than caching one — correct by construction, not by careful
  sequencing in every caller.
- `cookie-parser` is required middleware ahead of the session/CSRF middleware — csrf-csrf
  reads the existing CSRF cookie off `req.cookies` to validate the header against it.

### Password hashing

Argon2id (`argon2` npm package, native binding) with the library's defaults, via
`argon2.hash(password, { type: argon2.argon2id })` / `argon2.verify(hash, password)`.
Never MD5/SHA/bcrypt. The hash is stored in `User.passwordHash`, a schema field with
`select: false` — it's never returned by a normal query, and even if a query explicitly
re-selects it, the model's `toJSON`/`toObject` transform strips it before it could reach
a response body.

### Email verification

- On register: a 32-byte random token (`crypto.randomBytes(32).toString('hex')`,
  `server/src/utils/tokens.js`) is generated, its SHA-256 hash stored in
  `verificationTokenHash` (24-hour expiry in `verificationTokenExpiresAt`), and the
  **plaintext** token is emailed as `${APP_PUBLIC_URL}/verify-email?token=...` — never
  stored anywhere itself.
- `POST /auth/verify-email` hashes the submitted token and looks up the match; "no such
  token" and "expired token" return the identical `400` message, and a token is cleared
  (single-use) the moment it succeeds, so replaying it afterward also lands on that same
  generic error.
- `POST /auth/resend-verification` returns the identical generic response whether the
  account doesn't exist or is already verified, and only actually sends an email in the
  one case where it's useful (account exists, not yet verified) — this is the standard
  account-enumeration defense: the response can't be used to probe which emails have
  accounts.
- `POST /auth/login` on an unverified account returns `403` with `errors: [{ code:
  'email_not_verified' }]` — a structured code (not just message-matching) that the
  frontend uses to show a "resend verification" action inline.

### Password recovery and change

- **Forgot password** (`POST /auth/forgot-password`): same token-hash-not-plaintext
  pattern as verification, but a **1-hour** expiry (`PASSWORD_RESET_TOKEN_TTL_MS`,
  deliberately short since a leaked reset link is a full account takeover). Identical
  generic response (`"If an account exists for that email, we've sent a reset link."`)
  regardless of whether the account exists.
- **Reset password** (`POST /auth/reset-password`): hashes the submitted token, same
  generic `400` for "no such token" and "expired", sets a new Argon2id hash, clears the
  reset token fields, and sets `passwordChangedAt` — invalidating every existing session
  for that account everywhere, since the request itself isn't authenticated and there's no
  "current session" to spare.
- **Change password** (`PATCH /auth/change-password`, authenticated): requires the
  current password (re-verified via `argon2.verify`, `401` if wrong), sets a new hash and
  `passwordChangedAt`, then immediately refreshes its own session's `issuedAt` so the
  acting session stays valid while every other session for the account is invalidated.

### Profile management

`GET /api/v1/users/me` / `PATCH /api/v1/users/me` (authenticated). The update schema
(`server/src/modules/users/user.validation.js`) is `.strict()` at both the top level and
the nested `profile` object — an unknown field (`role`, `email`, `accountStatus`,
`passwordHash`, any token field) makes the whole request `400` rather than being silently
dropped. The controller then builds the Mongo `$set` object field-by-field from the
already-validated body (never `$set: req.body`), so there's no path from client input to
a protected field even if the schema were ever loosened by mistake. Email changes are not
supported by this endpoint at all in this phase (a real email change would need its own
re-verification flow, out of scope here).

### Administrator accounts

There is **no public endpoint that creates an admin account** — the only way is
`node src/scripts/createAdmin.js`, an interactive local CLI (`server/src/scripts/
createAdmin.js`) that:

- prompts for name/email/password, masking the password at the terminal (raw-mode stdin,
  no echo, no shell history exposure);
- validates email format and password strength before touching the database;
- rejects a duplicate email (both an explicit pre-check and a fallback on Mongoose's
  duplicate-key error, for the race case);
- hashes with Argon2id and marks the account `emailVerified: true` (it was just created
  by someone with direct database access, so there's nothing left to verify by email);
- never logs the password.

`GET /api/v1/users` (list users) is admin-only (`authenticate` + `authorize('admin')`) —
the first real HTTP route exercising `authorize()`, not just its own unit tests.

### Environment variables (server)

| Variable | Required | Purpose |
|---|---|---|
| `SESSION_SECRET` | **Yes, always** | Signs the session cookie. Server refuses to start without it (no insecure default). Generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. |
| `MONGODB_URI` | Yes in production; optional in dev | Sessions + all data. Missing in production → startup throws. Missing in dev → degraded mode (in-memory sessions, `/health/ready` reports the database down). |
| `FRONTEND_ORIGINS` | Yes | Comma-separated exact origins allowed to call the API with credentials. |
| `APP_PUBLIC_URL` | Yes | Base URL used to build the verification/reset links emailed to users. |
| `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM` | No | Resend credentials. Both unset → the mock email provider is used automatically (logs `to`/`subject` to the console, never sends anything real) — safe default for local dev, loudly warns if that happens in production. |

### Local development

1. `docker compose up -d` (or any local MongoDB) — `MONGODB_URI` in `server/.env` should
   point at it.
2. Generate a `SESSION_SECRET` as above and put it in `server/.env` (git-ignored, never
   committed).
3. Leave `EMAIL_PROVIDER_API_KEY`/`EMAIL_FROM` unset — the mock provider logs
   `[email:mock] to=... subject="..."` to the server console; for a full manual
   verification/reset walkthrough, read the token out of the actual verification/reset URL
   by inspecting the mock provider's records (`_sent`) or, for a quick local check, update
   `emailVerified` directly in MongoDB rather than wiring a real mailbox.
4. Run `node src/scripts/createAdmin.js` once to get an admin account for testing
   `GET /api/v1/users`.
5. `npm run dev` (server) and the frontend's own `npm run dev`, from `http://localhost:5173`
   — same registrable domain as `http://localhost:4000`, so cookies work with no proxy.

### Production email configuration

Set `EMAIL_PROVIDER_API_KEY` (a Resend API key) and `EMAIL_FROM` (a verified Resend
sending address) in the hosting platform's environment configuration. Until both are set,
`getEmailProvider()` (`server/src/services/email/index.js`) falls back to the mock
provider and **prints a warning if that happens while `NODE_ENV=production`** — a
production deployment silently running on the mock provider (no real verification/reset
emails ever sent) is a configuration bug, not an acceptable state, and this makes it
visible in the logs rather than failing silently.

### Known security limitations (honest, not fixed in this phase)

- **No account lockout beyond rate limiting.** Login/reset/resend are rate-limited per IP
  (`express-rate-limit`), but there's no per-account lockout or escalating delay after
  repeated failures against one specific account from different IPs.
- **No multi-factor authentication.**
- **No email-change flow.** `PATCH /users/me` explicitly rejects an `email` field; changing
  the email on file isn't supported in this phase.
- **No account-deletion endpoint.** "Reset this device" in the frontend only signs out and
  clears local browser state — it was never wired to delete the actual account, and the
  copy says so.
- **Disallowed-CORS-origin requests currently return `500`**, not a clean `4xx` — the
  `cors` middleware's rejection path (pre-existing, from before Phase 5) throws rather than
  calling `next()` with a handled error. Not a security hole (no CORS headers are sent
  either way, so the browser still blocks the response from being read), just an
  unpolished status code — flagged here rather than silently left for someone else to
  rediscover.
- **Production cookie/domain arrangement is still a deployment decision**, not resolved by
  this phase — see "Cookie and domain assumptions" above.
