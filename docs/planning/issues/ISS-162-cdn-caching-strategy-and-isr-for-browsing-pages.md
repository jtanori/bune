# ISS-162: CDN/caching strategy and ISR for browsing pages

- **Issue**: ISS-162
- **Status**: Ready (planning complete; implementation not started)
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P2 — `performance`
- **Subsystem**: `vercel.json`, `src/app/[locale]/{page,catalog,products/[slug]}.tsx`, `next.config.ts` images config, `docs/operations/OPERATIONS.md`
- **GitHub**: #83 — https://github.com/jtanori/com/issues/83
- **Depends on**: ISS-190 (storefront rendering, joined queries, pagination — F-C01/F-P01/F-P02), which owns the same files; see the sequencing note in Scope
- **Blocks**: none
- **Source**: `docs/planning/GLOBAL-AUDIT.md` (canonical cross-references preserved)

## Problem

GLOBAL-AUDIT **G-P01, G-P02** (canonical: STOREFRONT-AUDIT **F-C01**, **F-P02**, **F-P03**): browsing pages are statically rendered at build time with no `revalidate`, so a product added after deploy never appears until the next build; the catalog loads every row and filters in memory; and there is no CDN policy for static assets (`vercel.json` does not exist).

These are recorded canonically in the storefront audit — this issue owns the *infrastructure* half (caching, CDN, images config) and must be sequenced with the F-C01/F-P02 fixes rather than duplicating them.

## Scope

- `revalidate = 60` (home/catalog) and `revalidate = 300` (PDP), with `revalidateTag("catalog")` on product/variant/inventory mutations (admin actions already funnel through services, so tag from there).
- `vercel.json` static-asset cache headers (delivered by fix 06) — keep.
- `next.config.ts` images: add the S3/production host, enable `formats: ["image/avif","image/webp"]`, keep the localhost MinIO entry only for non-production.
- Document the CDN story + cache invalidation triggers in `OPERATIONS.md` ("Cache invalidation" subsection).
- Coordinate pagination with **ISS-190** (F-P01/F-P02) so the cached page is bounded. ISS-190 owns the page-level rendering decision, joined queries and catalog pagination; this issue owns CDN headers, tag invalidation and image config once the page is cacheable.

## Acceptance criteria

- [ ] Home/catalog/PDP revalidate on a timer and on catalog mutations.
- [ ] A newly created product appears within one revalidation window without a redeploy.
- [ ] Static assets are `immutable` cached; images are optimized + CDN-served.
- [ ] Cache invalidation documented in OPERATIONS.md.

## Verification level

Integration (mutation → tag revalidation) + manual CDN header check

## Tracker

ADR-037 retired `sync-issue-plans.ts`; the GitHub issue body is the system of record. This file is scratch and may be archived when the issue closes.

## Sequencing correction (2026-12-09)

"ISS-133 primitives" was a stale identifier from the pre-2026-12-05 numbering
scheme (`ISS-131…ISS-155`, never written). The storefront remediation block was
re-planned to `ISS-190…ISS-199`; pagination and joined queries are **ISS-190**
(see `STOREFRONT-AUDIT.md` §7). The reference above now points there.

The F-C01 premise also needs re-verification before this issue claims a timer.
The localized layout reads `cookies()` (theme/user), the catalog reads
`searchParams`, and the PDP reads `headers()` for the CSP nonce, so those routes
are request-time dynamic today. A `revalidate` export is inert until the
localized shell is cacheable. ISS-190 records the measured rendering mode;
this issue should not claim "revalidate on a timer" for a route that cannot
cache. Reconcile the acceptance criteria with that evidence before starting.

<!-- synced-by: sync-issue-plans -->
