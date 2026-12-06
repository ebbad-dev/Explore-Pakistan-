# Security

What's in place, why, and what's explicitly not covered yet. Written against the
Phase 5 (authentication) implementation — see `docs/AUTHENTICATION.md` for the auth flows
themselves; this file is about the cross-cutting protections.

## Transport and headers

- `helmet()` (`server/src/app.js`) sets the standard security headers (CSP, HSTS,
  `X-Content-Type-Options`, `X-Frame-Options`, etc.) on every response, defaults mostly
  unmodified.
- `app.set('trust proxy', 1)` — required behind a reverse proxy (Render) for correct
  secure-cookie detection and rate-limit IP resolution; without it, every request looks
  like it's coming from the proxy's own address.
- Cookies are `httpOnly` always, and `secure` whenever `NODE_ENV=production` — never sent
  over plain HTTP in production.

## CORS

`server/src/app.js`'s `cors()` configuration is an **explicit allowlist**
(`FRONTEND_ORIGINS`, comma-separated), not a wildcard — `credentials: true` on a CORS
response requires an explicit origin, and the browser rejects `Access-Control-Allow-
Origin: *` combined with credentials outright, so a wildcard wasn't an option here even
before the security reasoning. Requests with no `Origin` header (same-origin, curl, server-
to-server) are allowed through; anything with an `Origin` not on the list is rejected.

**Known rough edge**: a rejected origin currently surfaces as a plain `500` (the `cors`
middleware's rejection callback throws, pre-existing from before Phase 5, not something
this phase introduced or fixed) rather than a clean `403`. This does not weaken the
protection itself — no `Access-Control-Allow-Origin` header is sent either way, so the
browser still refuses to let the disallowed page's script read the response — it's purely
a status-code/logging cleanliness issue, verified directly:

```
$ curl -s -i -H "Origin: http://evil.example.com" https://.../api/v1/auth/csrf-token
HTTP/1.1 500 Internal Server Error
(no Access-Control-Allow-Origin header present)
```

## CSRF

Double-submit cookie pattern via `csrf-csrf`, bound to the session id (see
`docs/AUTHENTICATION.md`'s CSRF section for the mechanics). Every state-changing
`/auth/*` and `/users/*` route requires it; read-only `GET` routes don't.

Verified against a real running server (not just the in-process test suite): a login
attempt with a valid session cookie but no `x-csrf-token` header is rejected —

```
{"success":false,"message":"invalid csrf token","errors":[]}
```

## Session fixation

`req.session.regenerate()` on every successful login issues a brand-new session id before
any identity is attached to it, so a session id an attacker set in the victim's browser
before login (classic fixation) is simply a different, unauthenticated session after the
real login completes.

## Account enumeration

Login, resend-verification, and forgot-password all return identical responses regardless
of whether the underlying account exists (see `docs/AUTHENTICATION.md` for exact wording).
Login additionally pays the same Argon2 cost for a nonexistent account as it would for a
wrong password, so response timing doesn't leak which case occurred either.

## Password storage

Argon2id via the `argon2` package's defaults. Never returned by any query by default
(`select: false` on the schema field) and stripped from every serialized response by the
model's `toJSON`/`toObject` transform even if a query explicitly re-selects it — two
independent layers, not relying on either one alone.

## Rate limiting

`express-rate-limit`, per-route instances (a shared instance across unrelated routes was
an actual bug caught and fixed during development — see `docs/IMPLEMENTATION_PROGRESS.md`):

| Scope | Limit |
|---|---|
| All `/api/*` | 300 requests / 15 min / IP |
| `/auth/register`, `/auth/login`, `/auth/verify-email`, `/auth/reset-password`, `/auth/change-password` | 20 / 15 min / IP |
| `/auth/resend-verification` | 5 / hour / IP |
| `/auth/forgot-password` | 5 / hour / IP (separate counter from resend-verification) |

Disabled under `NODE_ENV=test` so the automated test suite's own request volume doesn't
self-throttle; a dedicated test (`server/tests/auth.rate-limit.test.js`) exercises the real
(non-skipped) limiter configuration in isolation to confirm it actually throttles.

## Input validation

Every request body/query is validated with Zod before it reaches a controller
(`server/src/middleware/validate.js`). The user-profile update schema is `.strict()` so an
unrecognized field (an attempt to inject `role`, `email`, `accountStatus`, `passwordHash`,
or any token field) is rejected outright with `400`, rather than silently dropped — a
caller probing for an injection point gets an explicit rejection, and the controller
additionally never does `$set: req.body` regardless, building the update object
field-by-field from an explicit allowlist.

## Secrets handling

- `SESSION_SECRET` has no insecure default — the server refuses to start without it
  (`server/src/config/env.js`).
- `server/.env` is git-ignored (verified via `git check-ignore -v server/.env`) and never
  committed.
- Nothing secret is ever logged — not the session secret, not passwords (not even in the
  admin-bootstrap CLI's prompts), not password reset/verification tokens (only their SHA-256
  hashes are stored; the plaintext only ever exists in the one email it's sent in).

## Known limitations (not addressed in this phase)

- No account lockout beyond per-IP rate limiting.
- No multi-factor authentication.
- No email-change flow (rejected outright by the profile-update endpoint).
- No real account-deletion endpoint — the frontend's "reset this device" only clears local
  browser state and signs out; it does not delete the account, and its copy says so.
- Production's cookie/domain arrangement (Netlify + Render being different registrable
  domains) is a deployment decision still open — see `docs/AUTHENTICATION.md`'s "Cookie and
  domain assumptions". Local development is unaffected (same registrable domain,
  different port).
