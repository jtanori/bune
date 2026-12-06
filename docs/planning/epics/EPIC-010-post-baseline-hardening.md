# EPIC-010: Post-Baseline Production Hardening (FUNCTIONAL to FINISHED)

- **Status**: Open
- **GitHub**: #1
- **Baseline Commit**: `bed0a78`
- **Audit Reference**: Codebase Reality Audit (2026-12-02)

## Objective
Transition the remaining 6 `FUNCTIONAL` subsystems identified in the post-baseline Reality Audit (`Auth/MFA`, `Booking Lifecycle Jobs`, `Booking Emails`, `Theme Slot/Screen Wiring`, `Outbound Payment Intents`, and `Test Harness Hardening`) to `FINISHED` status with full automated test evidence.

## Child Issues
- [x] `ISS-101`: Enforce TOTP MFA verification during sign-in — 2026-12-03: AC-4 suite
  authored (`tests/integration/auth-mfa.test.ts`, 5 tests, PR #30) and green against live
  PostgreSQL on CI run 47062942666 (all six gates ✓). Was prematurely checked once before;
  now genuinely closed — see issue file's Resolution section.
- [ ] `ISS-102`: Schedule & wire booking lifecycle background jobs (slot expiry & reminders) —
  audit 2026-12-03: delivered via ISS-110's sweep design; AC-2 assertion gap; integration
  re-run pending. Was prematurely checked; see issue file.
- [ ] `ISS-103`: Replace stubbed booking email logger with real SMTP/Mailpit templates —
  audit 2026-12-03: reminder path wired, but confirm/reschedule/cancel call sites are missing
  in `booking/service.ts`. Was prematurely checked; see issue file.
- [ ] `ISS-104`: Wire `<StoreSlot>` and `<CommerceScreen>` into storefront routes
- [ ] `ISS-105`: Implement outbound payment intent/session creation for Stripe & Conekta
- [x] `ISS-106`: Harden test harness: source-referenced i18n key scanner & Jitsi unit tests
- [x] `ISS-107`: Replace `reports/latest.md` symlink with portable file copy in `scripts/verify.sh`
- [x] `ISS-108`: Generalize LLM configuration to OpenAI-compatible providers
- [x] `ISS-111`: Establish ADR-030 Continuous Documentation Standard & reconcile stale/empty docs
- [x] `ISS-109`: TOTP clock-drift tolerance (closed)
- [x] `ISS-110`: Booking reminders + scheduler deployment (closed)
- [x] `ISS-112`: Standardize multi-agent git worktree workflow
- [ ] `ISS-113`: Expand product core (sale price, attributes, logistics, custom options)
- [ ] `ISS-114`: System-wide marketing & SEO (sitemap, JSON-LD, newsletter)

## Release engineering
- [ ] `ISS-128`: Reliable production promotion and migration execution
  (single-environment) — planned; see
  `docs/planning/issues/ISS-128-production-promotion-and-migration-execution.md`.
- [x] `ISS-129`: Deployment setup tooling and environment promotion (PR A) —
  Done via [PR #73](https://github.com/jtanori/com/pull/73) (merged `451198a`);
  see
  `docs/planning/issues/ISS-129-deployment-setup-tooling-and-env-promotion.md`.
- [ ] `ISS-130`: Starter distribution and downstream upgrade path (PR B) — **blocked on
  owner**, not on code: docs, `STARTER_VERSION`, and the read-only
  `scripts/upgrade-check.sh` merged in [PR #76](https://github.com/jtanori/com/pull/76)
  (`451198a`) and all eight ACs are checked. The last criterion is one recorded run
  against a real downstream repository, which this repo cannot supply. See
  `docs/planning/issues/ISS-130-starter-distribution-and-downstream-upgrades.md`.
