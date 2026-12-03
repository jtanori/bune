# EPIC-010: Post-Baseline Production Hardening (FUNCTIONAL to FINISHED)

- **Status**: Open
- **Baseline Commit**: `bed0a78`
- **Audit Reference**: Codebase Reality Audit (2026-12-02)

## Objective
Transition the remaining 6 `FUNCTIONAL` subsystems identified in the post-baseline Reality Audit (`Auth/MFA`, `Booking Lifecycle Jobs`, `Booking Emails`, `Theme Slot/Screen Wiring`, `Outbound Payment Intents`, and `Test Harness Hardening`) to `FINISHED` status with full automated test evidence.

## Child Issues
- [x] `ISS-101`: Enforce TOTP MFA verification during sign-in
- [x] `ISS-102`: Schedule & wire booking lifecycle background jobs (slot expiry & reminders)
- [x] `ISS-103`: Replace stubbed booking email logger with real SMTP/Mailpit templates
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