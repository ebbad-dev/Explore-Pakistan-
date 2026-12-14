# Phase 13B — Post-Phase-13 Hardening & Documentation Reconciliation

Scope: close the engineering issues `PROJECT_CONTEXT_HANDOFF.md` carried forward from
Phase 13 — the admin E2E instability, two stale documentation claims, and an assessment
of pre-existing untracked files — without starting Phase 14 or Phase 15, and without
any architecture change, new feature, or refactor beyond what each fix strictly
required.

## 1. Initial repository state (verified before any change)

- Branch: `master` (pushes to the GitHub remote's `main`).
- Local HEAD: `943525e5f1ed73c59bd28118b7a97451462b97c1`.
- `origin/main` (after `git fetch`): `943525e5f1ed73c59bd28118b7a97451462b97c1` —
  identical to local HEAD.
- `git status --porcelain`: only four untracked items, all pre-existing from before this
  pass — `artifacts/`, `docs/PHASE_9_AUDIT.md`, `docs/PHASE_10_AUDIT.md`,
  `docs/PHASE_10H_AUDIT.md`. No modified or staged files. Nothing was reset, cleaned,
  stashed or deleted during this pass.

## 2. Problems investigated

1. The admin E2E suite (`playwright.admin.config.js`) failing in
   `e2e/admin/supplierEnquiries.spec.js` only when run as part of the full 22-test
   suite, never in isolation (per `PROJECT_CONTEXT_HANDOFF.md` §15).
2. `docs/SECURITY.md`'s "Known limitations" section claiming membership trip-count
   limits are frontend-only, contradicted by Phase 13's actual
   `assertTripLimit`/`trip.controller.js` enforcement.
3. `docs/DEPLOYMENT.md`'s environment-variable table predating Phase 13, missing the
   `PAYFAST_*`/`SAFEPAY_*` variables.
4. Four pre-existing untracked items in the working tree, needing a disposition
   recommendation (not an automatic commit).

## 3. Root-cause analysis — the E2E instability

**Root cause: the general `/api` rate limiter in `server/src/app.js` (300 requests per
15-minute window) had no test-environment skip, unlike every other rate limiter in this
codebase** (`authLimiter` and the email-action limiters in `auth.routes.js`, and the
concierge/review-submission limiters each already use the established
`skip: () => env.nodeEnv === 'test'` convention). The full admin E2E suite runs 22 tests
across 5 spec files against one shared backend process for the whole run (one worker,
`fullyParallel: false`, per `playwright.admin.config.js`). Phase 13 added a new spec
(`e2e/admin/membership.spec.js`, 2 tests) with a meaningful number of additional API
calls (page loads, CSRF-token fetches, checkout, payment reads, a webhook call, admin
payment search and a refund) layered onto an already-substantial existing request
volume from the other four specs. This pushed the cumulative request count from the
single test IP past 300 within the suite's ~2-minute run, so requests made by whichever
spec ran later (`supplierEnquiries.spec.js`, alphabetically last) started receiving real
`429 Too Many Requests` responses — which the frontend surfaces as a failed fetch, not a
rendered error the Playwright assertions were looking for. This was never a bug in the
supplier-enquiry feature itself.

**Evidence gathered**:
- Running `membership.spec.js` + `supplierEnquiries.spec.js` together (just those two
  files) passed cleanly (4/4) — ruling out a direct interaction between those two specs
  specifically (e.g., shared account state, leaked session, stale DOM).
- A temporary diagnostic (`handler` on the general rate limiter logging
  `[ratelimit-diagnostic] 429 on <method> <url>` before responding) was added and the
  **full 22-test suite** was re-run. The log showed, immediately before and during the
  failing tests:
  ```
  [ratelimit-diagnostic] 429 on GET /api/v1/auth/me
  [ratelimit-diagnostic] 429 on GET /api/v1/destinations?page=1&limit=50
  [ratelimit-diagnostic] 429 on GET /api/v1/packages?page=1&limit=50
  [ratelimit-diagnostic] 429 on GET /api/v1/auth/me
  ```
  directly preceding both `supplierEnquiries.spec.js` failures, confirming the limiter
  was the actual, direct cause — not a coincidence or a different flake.

## 4. Files changed and reasons

| File | Change | Reason |
|---|---|---|
| `server/src/app.js` | Added `skip: () => env.nodeEnv === 'test'` to the general `/api` rate limiter (the diagnostic `handler` used during investigation was removed before this became the real fix — never left in). | Closes the root cause in §3, applying the exact convention already used by three other rate limiters in this codebase rather than inventing a new pattern. Throttling in production is unaffected; only the test-environment ceiling, which was never meant to apply to automated test traffic, is removed. |
| `docs/SECURITY.md` | Rewrote one bullet in "Known limitations" — see §5. | Documentation accuracy; the claim was false as of Phase 13. |
| `docs/DEPLOYMENT.md` | Added `PAYFAST_*`/`SAFEPAY_*` rows to the env-var table, a new "Membership checkout payment providers" section, and a sixth pre-deployment checklist item. | Documentation completeness; see §6. |

No other file was modified. No frontend file was touched. No test was weakened,
skipped, or had its assertions loosened — the fix is entirely in the general rate
limiter's configuration.

## 5. Documentation correction — `docs/SECURITY.md`

The stale bullet (previously: *"Membership trip-count limits... are enforced only in
the frontend... there is no server-side cap..."*) was rewritten to state plainly that,
as of Phase 13, `assertTripLimit` (`server/src/modules/memberships/membership.service.js`)
is called from `trip.controller.js`'s `createTrip`, `duplicateTrip`, and per-item inside
`importTrips`'s batch-import loop, against the account's real current plan
(`getPlanForUser`), and that an over-limit request is rejected with a real `403`. A
second sentence was added stating **explicitly that collection limits remain
frontend-only**, because collections still have no server-side persistence at all —
this was a hard constraint in this pass's brief ("Do not claim collection limits are
enforced server-side") and is also simply true. The rest of `docs/SECURITY.md`'s
structure and every other "Known limitations" bullet is unchanged.

**Verification of the enforcement paths before writing the correction** (read directly
from source, this session):
- `trip.controller.js:60` — `createTrip` calls `assertTripLimit(req.user._id, Trip)`
  before creating.
- `trip.controller.js:99` — `duplicateTrip` calls it after the ownership check, before
  duplicating.
- `trip.controller.js:141` — `importTrips`'s per-item loop calls it before each item's
  `Trip.create`, so a batch import succeeds up to the limit and reports the rest as
  individually failed rather than aborting the whole batch.
- `membership.service.js:33-40` — `assertTripLimit` resolves the account's real plan via
  `getPlanForUser` (which itself resolves through `getActiveMembership`, treating a
  missing or lapsed `Membership` row as the free Explorer plan), counts the account's
  real `Trip` documents, and throws `ApiError(403, ...)` if the request would exceed the
  plan's `limits.trips`. An unlimited plan (`Infinity`) returns immediately.

## 6. Documentation correction — `docs/DEPLOYMENT.md`

Added, without altering any existing row or section:
- Two new env-var table rows for `PAYFAST_BASE_URL`/`PAYFAST_MERCHANT_ID`/
  `PAYFAST_SECURED_KEY` and `SAFEPAY_API_KEY`/`SAFEPAY_SECRET_KEY`/
  `SAFEPAY_WEBHOOK_SECRET`/`SAFEPAY_ENV`.
- A new "Membership checkout payment providers" section explaining the selection order
  (PayFast → Safepay → mock), the production 503-if-unconfigured behavior, and —
  explicitly, per this pass's constraints — that neither adapter has ever been
  exercised against a real sandbox, that PayFast's adapter cannot complete a real
  payment at all by design (fail-closed webhook/verify), that Safepay's signature
  algorithm and order-creation endpoint are unverified, that the mock provider is safe
  only for dev/test, and that the admin refund action never calls a real provider API.
- A sixth item in the "Before any real deployment" checklist, pointing at the new
  section and requiring real sandbox verification before relying on either provider for
  a real customer payment.

No secret values, credentials, or placeholders resembling real credentials were added
anywhere — every variable is documented by name and purpose only, consistent with
`server/.env.example`'s own convention of shipping every value blank.

## 7. Test commands and exact results (this session)

| Check | Command | Result |
|---|---|---|
| Backend full suite, after the rate-limiter fix | `cd server && npx vitest run` | **711/711 passing**, 60/60 test files — clean run, no worker-crash flake this time |
| Frontend full suite | `npx vitest run` | **337/337 passing**, 37/37 test files |
| Production build | `npx vite build` | Clean; same pre-existing chunk-size warning as before (bundle ~863 KB minified) — unrelated to this pass, not addressed (out of scope) |
| `npm audit --omit=dev` (root) | | **0 vulnerabilities** |
| `npm audit --omit=dev` (`server/`) | | **0 vulnerabilities** |
| Full admin E2E suite, **before** the fix (diagnostic run) | `npx playwright test --config=playwright.admin.config.js` | 20/22 passing — the 2 `supplierEnquiries.spec.js` failures reproduced, with the diagnostic log confirming 429s as the cause |
| Full admin E2E suite, **after** the fix | `npx playwright test --config=playwright.admin.config.js` | **22/22 passing**, run once |
| Full admin E2E suite, **after** the fix, re-run for confidence | `npx playwright test --config=playwright.admin.config.js` | **22/22 passing** again, second consecutive clean run |

All results above were freshly executed this session, not carried over from
`PROJECT_CONTEXT_HANDOFF.md`'s prior numbers (which predate this fix).

## 8. Regression verification

- No membership E2E behavior regressed: `e2e/admin/membership.spec.js` passed as part
  of both post-fix full-suite runs (tests 8–9 in the list reporter output).
- No other admin E2E spec regressed: all 20 previously-passing tests remained passing
  in both post-fix runs.
- No backend or frontend unit/component test regressed: both suites are at the same
  pass counts as `docs/PHASE_13_AUDIT.md` recorded (727 total backend incl. the two
  membership files / 337 frontend), now additionally confirmed clean with **zero**
  worker-crash flake on this session's backend run (the previously-documented Windows
  `mongodb-memory-server` flake, F-2 from Phase 10I, is a separate, pre-existing,
  unrelated issue — not reproduced this run, not claimed fixed by this pass).
- Production build output is unchanged in size/shape from before this pass (same bundle
  hash content, same single chunk-size warning) — confirming no frontend behavior was
  altered, since no frontend file was touched.

## 9. Issues that remain unresolved (explicitly out of scope for this pass)

- **PayFast/Safepay real sandbox verification** — still not possible without real
  credentials, which remain unavailable. No protocol details were invented to "complete"
  this; the fail-closed safeguards in both adapters are untouched.
- **Netlify/Render cookie-domain decision** — untouched; no cookie, CORS, or domain
  configuration was changed anywhere in this pass.
- **Supplier marketplace / research-CSV-to-live-supplier conversion** — untouched; no
  research data was turned into live `Supplier` records.
- **F-2 (Phase 10I) — Windows `mongodb-memory-server` worker-crash flake** — not
  reproduced this session, not investigated or fixed by this pass (it is a different,
  pre-existing issue from the one this pass targeted).
- **Frontend bundle size / no code-splitting (F-3, Phase 10I)** — unchanged, out of
  scope.
- **The four pre-existing untracked items** — assessed (§10) but deliberately **not**
  staged, committed, or deleted, per this pass's explicit instruction.

## 10. Untracked-item assessment and recommendation

| Item | Finding | Recommendation |
|---|---|---|
| `docs/PHASE_9_AUDIT.md` (695 lines), `docs/PHASE_10_AUDIT.md` (867 lines), `docs/PHASE_10H_AUDIT.md` (643 lines) | All three are complete, substantial phase-audit documents (not drafts or stubs). All three are **actively referenced by already-committed documentation** — `git grep` confirms references from `README.md`, `docs/IMPLEMENTATION_PROGRESS.md`, `docs/PHASE_10H_COMPLETE.md`, `docs/PHASE_10I_AUDIT.md`, `docs/PHASE_11E_AUDIT.md`, `docs/REVIEWS.md`, `docs/ROADMAP.md`, and this project's own `PROJECT_CONTEXT_HANDOFF.md`. They contradict nothing newer — each documents its own named phase and nothing since has superseded their content. | **Recommend committing them**, in their own small housekeeping commit, separate from any feature work — the committed documentation tree currently has dangling references to files that were never actually added to version control, which is a real (if minor) repository-integrity gap, not a stylistic one. |
| `artifacts/` (14 MB, two subfolders of Phase 10H browser-verification PNG screenshots) | Legitimate QA evidence, **explicitly referenced by path** from the already-committed `docs/PHASE_10H_COMPLETE.md` (e.g. `artifacts/phase-10h-map-layers/01-roadmap-default.png`). Not excluded by `.gitignore` (checked: no `artifacts` entry exists). | **Judgment call, not a clear-cut recommendation**: these are real evidence a committed doc points to, so committing them preserves that reference. The tradeoff is permanent binary-image bloat in git history (14 MB, won't shrink by later deletion). Two reasonable options: (a) commit as-is, accepting the one-time 14 MB cost, since no other phase in this project has needed `git-lfs` and the size is modest; or (b) keep them local-only / move to external storage and edit `docs/PHASE_10H_COMPLETE.md`'s links accordingly. **This decision belongs to the project owner**, not to this pass. |

Nothing in this table was staged, committed, or deleted during this pass.

## 11. Final recommendation for the next milestone

This pass closed the specific issues named in its brief. With those closed:

- If the project owner obtains real PayFast or Safepay sandbox credentials, a focused
  "Phase 13C — payment provider verification" pass is the natural next step before
  anything else payment-related, since it is the single largest concrete risk carried
  forward (a membership payment cannot actually complete in production today).
- Otherwise, proceeding to **Phase 14 (UI/UX redesign)** is reasonable once a real
  design brief exists (per `PROJECT_CONTEXT_HANDOFF.md` §19, its scope is still
  undocumented beyond the name).
- **Phase 15 (deployment) should still not start** until the Netlify/Render
  cookie-domain decision is made — unchanged from the prior handoff's recommendation,
  since this pass deliberately left that decision untouched.
- The untracked-item recommendations in §10 are low-risk, low-effort housekeeping that
  could reasonably be done at any time, independent of which phase comes next.
