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
