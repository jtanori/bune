# ISS-161: Nonce-based CSP and tightened asset origins

- **Issue**: ISS-161
- **Status**: Ready (planning complete; implementation not started)
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P2 — `security`
- **Subsystem**: `next.config.ts`, new `middleware.ts`, `src/app/[locale]/layout.tsx`
- **GitHub**: — (not yet created; run `gh issue create` then add the number here)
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

- [ ] No `unsafe-eval` in production CSP; `unsafe-inline` removed from `script-src`.
- [ ] `img-src`/`connect-src` enumerate only the hosts the app actually uses.
- [ ] Playwright E2E passes under the enforced policy (no console CSP violations).
- [ ] Report-only → enforce transition documented.

## Verification level

E2E + manual browser console check

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field above.
2. `npx tsx scripts/sync-issue-plans.ts ISS-161 --dry-run` → review the diff.
3. `npx tsx scripts/sync-issue-plans.ts ISS-161 --apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
