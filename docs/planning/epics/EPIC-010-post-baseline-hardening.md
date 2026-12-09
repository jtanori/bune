# EPIC-010: Post-Baseline Production Hardening (FUNCTIONAL to FINISHED)

- **Status**: Open — every child is closed except `ISS-130`, which is blocked on owner evidence (one run against a real downstream repository), not on code.
- **GitHub**: #1
- **Baseline Commit**: `bed0a78`
- **Audit Reference**: Codebase Reality Audit (2026-12-02)

## Objective

Transition the remaining 6 `FUNCTIONAL` subsystems identified in the post-baseline Reality Audit (`Auth/MFA`, `Booking Lifecycle Jobs`, `Booking Emails`, `Theme Slot/Screen Wiring`, `Outbound Payment Intents`, and `Test Harness Hardening`) to `FINISHED` status with full automated test evidence.

## Child Issues

GitHub issue state is the record (ADR-037); the checkboxes below reflect the closed children as of 2026-12-09.

- [x] `ISS-101` — Enforce TOTP MFA verification during sign-in ([#2](https://github.com/jtanori/com/issues/2), closed)
- [x] `ISS-102` — Schedule & wire booking lifecycle background jobs ([#3](https://github.com/jtanori/com/issues/3), closed)
- [x] `ISS-103` — Replace stubbed booking email logger with real templates ([#4](https://github.com/jtanori/com/issues/4), closed)
- [x] `ISS-104` — Wire `<StoreSlot>` and `<CommerceScreen>` into storefront routes ([#5](https://github.com/jtanori/com/issues/5), closed)
- [x] `ISS-105` — Outbound payment intent/session creation for Stripe & Conekta ([#6](https://github.com/jtanori/com/issues/6), closed)
- [x] `ISS-106` — Harden test harness: i18n key scanner & Jitsi unit tests ([#7](https://github.com/jtanori/com/issues/7), closed)
- [x] `ISS-107` — Replace `reports/latest.md` symlink with a portable file copy ([#8](https://github.com/jtanori/com/issues/8), closed)
- [x] `ISS-108` — Generalize LLM configuration to OpenAI-compatible providers ([#9](https://github.com/jtanori/com/issues/9), closed)
- [x] `ISS-109` — TOTP clock-drift tolerance ([#10](https://github.com/jtanori/com/issues/10), closed)
- [x] `ISS-110` — Booking reminders + scheduler deployment ([#11](https://github.com/jtanori/com/issues/11), closed)
- [x] `ISS-111` — ADR-030 continuous documentation standard ([#12](https://github.com/jtanori/com/issues/12), closed)
- [x] `ISS-112` — Multi-agent worktree workflow ([#13](https://github.com/jtanori/com/issues/13), closed)
- [x] `ISS-113` — Expand product core (sale price, attributes, logistics, custom options) ([#14](https://github.com/jtanori/com/issues/14), closed)
- [x] `ISS-114` — System-wide marketing & SEO (sitemap, JSON-LD, newsletter) ([#15](https://github.com/jtanori/com/issues/15), closed)

## Release engineering

- [x] `ISS-128` — Reliable production promotion and migration execution ([#57](https://github.com/jtanori/com/issues/57), closed; shipped in `v0.1.1`)
- [x] `ISS-129` — Deployment setup tooling and environment promotion ([#59](https://github.com/jtanori/com/issues/59), closed; [PR #73](https://github.com/jtanori/com/pull/73), merged `451198a`)
- [ ] `ISS-130` — Starter distribution and downstream upgrade path ([#60](https://github.com/jtanori/com/issues/60)) — **blocked on owner**, not on code: docs, `STARTER_VERSION`, and the read-only `scripts/upgrade-check.sh` merged in [PR #76](https://github.com/jtanori/com/pull/76) (`451198a`) and all eight ACs are checked. The last criterion is one recorded run against a real downstream repository, which this repo cannot supply. See `docs/planning/issues/ISS-130-starter-distribution-and-downstream-upgrades.md`.

## Closing

Close this epic when `ISS-130`'s owner evidence is recorded or the item is explicitly carved out. Everything else is closed with evidence on its own issue.
