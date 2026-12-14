# Explore Pakistan — Canonical Roadmap

This is the one authoritative list of phases for this project, by completion status.
Each phase links to its own audit document under `docs/`, which has the real detail —
this file only tracks what's done, what's next, and what's explicitly out of scope.
Keep this file in sync whenever a phase starts or finishes; don't let phase history live
only in chat history.

## Completed phases

| Phase | Title | Audit |
|---|---|---|
| 0–5 | Repository baseline through production-quality authentication | `docs/PROJECT_AUDIT.md`, `docs/IMPLEMENTATION_PROGRESS.md` |
| 6 | Persistent trip planner and favourites | `docs/PHASE_6_AUDIT.md` |
| 7 | Admin dashboard and content management | `docs/PHASE_7_AUDIT.md` |
| 8 | Booking inquiry and management system | `docs/PHASE_8_AUDIT.md` |
| 9 | Destination reviews and community features | `docs/PHASE_9_AUDIT.md` |
| 10 | AI concierge / LLM integration | `docs/PHASE_10_AUDIT.md` |
| 10H | Google Maps integration | `docs/PHASE_10H_AUDIT.md`, `docs/PHASE_10H_COMPLETE.md` |
| 10I | Full-system regression and readiness audit | `docs/PHASE_10I_AUDIT.md` |
| 11D | Marketplace supply & readiness (originally miscommitted as "Phase 12") | `docs/PHASE_11D_AUDIT.md` |
| 11E | Connected trip planner — road distance / fuel-cost estimation | `docs/PHASE_11E_AUDIT.md` |
| 12 | Supplier enquiries & booking workflows | `docs/PHASE_12_AUDIT.md` |
| 13 | Real membership, entitlements & monetization | `docs/PHASE_13_AUDIT.md` |

## Not yet started

| Phase | Title | Notes |
|---|---|---|
| 14 | UI/UX redesign | Explicitly kept out of scope by every phase through 13. |
| 15 | Deployment / launch | Explicitly kept out of scope by every phase through 13. Phase 10I's audit already flagged the Netlify/Render verification gap this phase needs to resolve. |

## Known carry-forward items for future phases

- **Membership collection limits are not server-enforced** (Phase 13) — collections have
  no server-side persistence at all yet; only trip-plan limits are. A future phase that
  wants real collection-limit enforcement needs a `Collection` backend model first.
- **PayFast and Safepay payment adapters are unverified against real sandbox credentials**
  (Phase 13) — see `docs/PHASE_13_AUDIT.md`'s "What's actually blocked" section. PayFast's
  adapter cannot complete a real payment as shipped (by design, fail-closed) until a human
  with real credentials corrects it against the provider's actual integration guide.
- **No real discount/redemption code exists** (Phase 13) — no supplier or package has an
  established partner-discount agreement in this system's data yet; the 5%/10% figures
  shown to users are a display-only proposed calculation, never a real checkout discount.
