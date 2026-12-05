# ISS-162: CDN/caching strategy and ISR for browsing pages

- **Issue**: ISS-162
- **Status**: Ready (planning complete; implementation not started)
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P2 — `performance`
- **Subsystem**: `vercel.json`, `src/app/[locale]/{page,catalog,products/[slug]}.tsx`, `next.config.ts` images config, `docs/operations/OPERATIONS.md`
- **GitHub**: — (not yet created; run `gh issue create` then add the number here)
- **Depends on**: STOREFRONT-AUDIT F-C01/F-P02 (same files)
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
- Coordinate pagination (F-P02 / ISS-133 primitives) so the cached page is bounded.

## Acceptance criteria

- [ ] Home/catalog/PDP revalidate on a timer and on catalog mutations.
- [ ] A newly created product appears within one revalidation window without a redeploy.
- [ ] Static assets are `immutable` cached; images are optimized + CDN-served.
- [ ] Cache invalidation documented in OPERATIONS.md.

## Verification level

Integration (mutation → tag revalidation) + manual CDN header check

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field above.
2. `npx tsx scripts/sync-issue-plans.ts ISS-162 --dry-run` → review the diff.
3. `npx tsx scripts/sync-issue-plans.ts ISS-162 --apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
