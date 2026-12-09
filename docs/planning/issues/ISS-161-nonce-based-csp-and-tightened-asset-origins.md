# ISS-161: Nonce-based CSP and tightened asset origins

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.

- **Issue**: ISS-161
- **Status**: Implemented and verified 2026-12-09 via PR #165: nonce-based CSP enforced in middleware, no `unsafe-inline`/production `unsafe-eval`, origins enumerated, report sink live, and Playwright E2E passed with zero CSP violation reports.
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P2 — `security`
- **Subsystem**: `next.config.ts`, new `middleware.ts`, `src/app/[locale]/layout.tsx`
- **GitHub**: #82 — https://github.com/jtanori/com/issues/82
- **Depends on**: ISS-158 (middleware already introduced there)
- **Blocks**: none
- **Source**: `docs/planning/GLOBAL-AUDIT.md` (canonical cross-references preserved)

## Problem

GLOBAL-AUDIT **G-SEC02, G-SEC05**: the CSP in `next.config.ts` is largely decorative.

- `script-src 'self' 'unsafe-inline' 'unsafe-eval'` — `unsafe-eval` is not required by the App Router in production and `unsafe-inline` nullifies most XSS protection.
- `img-src 'self' data: blob: https:` and `connect-src 'self' https:` allow exfiltration to any HTTPS origin if an XSS lands.
- `frame-src` already correctly allowlists `https://meet.jit.si` (strength worth keeping).

## Scope

- Per-request nonce in `middleware.ts`; pass it to `<Script nonce>` / inline bootstrap via `headers()`; drop `unsafe-inline` from `script-src`.
- Drop `unsafe-eval` in production (keep in dev for HMR — conditional on `NODE_ENV`).
- Tighten `img-src` to `'self' data: blob:` + configured S3 host + `images.unsplash.com` (only while the demo seed uses it).
- Tighten `connect-src` to `'self'` + provider origins actually used (Stripe/Conekta iframe hosts stay in `frame-src`).
- Add `object-src 'none'`, `worker-src 'self' blob:`, `upgrade-insecure-requests`.
- Report-only phase first (`Content-Security-Policy-Report-Only`) with a report sink, then enforce.

## Acceptance criteria

- [x] No `unsafe-eval` in production CSP; `unsafe-inline` removed from `script-src`. — `script-src` is `'self' 'nonce-…'`; `unsafe-eval` is development-only.
- [x] `img-src`/`connect-src` enumerate only the hosts the app actually uses. — `'self'`, `data:`, `blob:`, the demo Unsplash origin, and the configured `S3_ENDPOINT`; `frame-src` uses `JITSI_BASE_URL`.
- [x] Playwright E2E passes under the enforced policy (no console CSP violations). — Full System Verification passed; the run logged zero `/api/csp-report` violations.
- [x] Report-only → enforce transition documented. — `CSP_REPORT_ONLY`/`CSP_REPORT_URI` and the staged rollout are documented in SECURITY.md, OPERATIONS.md, and ADR-041. A build-time 404 was found to ship nonce-less inline scripts and was made dynamic.

## Verification level

E2E + manual browser console check

## Tracker

ADR-037 retired `sync-issue-plans.ts`; the GitHub issue body is the system of record. This file is scratch and may be archived when the issue closes.

<!-- synced-by: sync-issue-plans -->
