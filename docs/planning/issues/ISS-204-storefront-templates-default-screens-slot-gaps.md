# ISS-204 — Storefront templates, default screens, and slot gaps

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.
- **Epic:** EPIC-014
- **Source:** DS-M02, DS-M03, DS-H02
- **GitHub**: #110
- **Status**: Verification — implementation, local gates, and hosted CI pass; owner closeout review is pending. Depends on ISS-200/201/203 template patterns, which are merged.

## Problem

Ten screen contracts exist and are wired, but only LandingScreen and CatalogScreen have pack implementations. The other eight defaults are page-local fallbacks. `PromoBar` renders inside Header instead of through its slot, and `CartDrawerSlotProps` is orphaned. The 458-line PDP client mixes media, options, stock, cart, and booking.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record

## Scope

- New `src/components/surfaces/`: `StorefrontTemplate`, `CheckoutTemplate`, `AuthTemplate`, `LegalTemplate`, `ErrorTemplate`; default implementations for all 10 screens extracted from page-local fallbacks.
- `src/themes/types.ts` / `slot-contracts.ts`: register `PromoBar` and `CartDrawer` as real slots (preferred) or remove them; add `PortalSlotName` if needed.
- Split `src/components/pdp/product-detail-client.tsx` into `PdpMediaGallery`/`PdpBuyBox`/`PdpDetails`/`PdpBooking`.
- Update `src/app/[locale]/*/page.tsx` to pass to contracted defaults; delete duplicated fallback markup.

## Out of scope

- Changing checkout/payment/order behavior.
- Redesigning the storefront.
- Replacing the legal data boundary (it must be preserved).

## Dependencies

- ISS-200, ISS-201, ISS-203 (template patterns).

## Acceptance criteria

- `AC-01`: All 10 screen contracts have a default implementation in `src/components/surfaces`.
- `AC-02`: Every declared slot has at least one `<StoreSlot>` usage or an explicit `reserved` annotation (test-enforced).
- `AC-03`: `PromoBar` and `CartDrawer` resolve through slots; no orphan props.
- `AC-04`: Every surface renders applicable `ready`/`loading`/`empty`/`error`/`unauthorized` states.
- `AC-05`: Legal/consent/checkout invariants are preserved (tests).
- `AC-06`: No page over 250 lines without an extracted surface.

## Security considerations

Preserve unchecked terms/privacy consent, links outside labels, `aria-describedby`, server-resolved legal versions, draft/integrity warnings outside overrides, MX statutory identity outside the footer slot, `checkoutAction`/`/api/v1/checkout` as the only order path, and collaborator revenue opacity.

## Test requirements

- Surface contract tests for all 10 screens.
- Slot usage test (usage or `reserved`).
- Existing legal/checkout e2e tests.
- PDP split regression tests.

## Verification

```bash
npm run test -- tests/integration/surfaces
npm run test:e2e -- tests/e2e/checkout tests/e2e/theme-fallback.spec.ts
npm run typecheck
npm run lint
```

## Required evidence

- Screen implementation matrix (all 10).
- Slot usage report.
- Legal/checkout invariant test output.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` (token/component/surface sections touched)
- `docs/specs/COMPONENT-CATALOG.md` (regenerated via `npm run catalog:build`)
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` (dated addendum for resolved `DS-*`)
- `docs/planning/ISSUES.md` and the GitHub issue body
- `docs/specs/PAGES_SPEC.md` (region maps)
- `docs/specs/THEMING_SPEC.md` (slot/screen status)

## Completion checklist

- [ ] All acceptance criteria pass with captured evidence
- [ ] `npm run verify` green (or CI green with the run linked)
- [ ] No tests, types, or lint weakened to pass
- [ ] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached

## Implementation closeout — 2026-12-09

Status: Verification. The source, tests, generated catalog, and documentation are complete in PR
[#157](https://github.com/jtanori/com/pull/157) on branch `arena/73cd11d3-com`. Hosted CI passes; the
issue remains open for owner closeout review.

### Delivered implementation

- AC-01: `src/components/surfaces/commerce-screen-defaults.tsx` now provides all ten defaults.
  Institutional props receive route-authored `children`; order-confirmation props receive public
  deliverable metadata while keeping authorized download controls in `children`.
- AC-02: every one of the 14 declared slots has a runtime `<StoreSlot>` usage. The source guard strips
  comments before checking, so documentation cannot satisfy the gate.
- AC-03: `PromoBar` and `CartDrawer` resolve through slots in the localized layout; no orphan
  `CartDrawerSlotProps` remains.
- AC-04: `SurfaceStateBoundary` keeps a stable `data-surface` marker in every state. All ten defaults
  forward state and state content; catalog loading and empty routes are wired.
- AC-05: checkout/legal integration and browser suites remain green. The source guards pin the legal
  identity/draft warning boundary, `LegalConsent`, and `checkoutAction`.
- AC-06: catalog/PDP data loaders were extracted; every localized page is at most 245 lines. The
  integration surface suite enforces the 250-line bound.

PDP composition is split into `PdpMediaGallery`, `PdpBuyBox`, `PdpDetails`, and `PdpBooking`, retaining
server-authored media/booking slots and fallback content. The five named templates now share
`SurfaceStateBoundary` rather than duplicating state markup.

### Verification evidence

The exact commands, acceptance matrix, screen matrix, slot report, and limitations are in
[`reports/ISS-204-VERIFICATION.md`](../../../reports/ISS-204-VERIFICATION.md).

- Unit: 97 files / 1,354 tests passed (includes the 75-test focused surface/PDP/props suite).
- Surface integration: 34 tests passed.
- Integration: 51 files / 286 tests passed.
- Browser: 66 Playwright tests passed with one theme test skipped by design, then that theme test
  passed separately with `THEME_PACKS=atelier-sample`. This includes checkout consent/journey/payment
  states, legal documents/owner/outage, storefront, catalog sale attributes, and PDP SEO/JSON-LD.
- Static: typecheck, lint, catalog generation/freshness, theme CSS freshness, and diff whitespace check
  passed. Production build generated 22 static pages.

The sandbox substitutes embedded PostgreSQL 19, s3rver, an HTTP Mailpit stub, and npm-distributed
Chromium for CI's PostgreSQL 16, MinIO, real Mailpit, and Playwright-managed browser. The aggregate
`npm run verify` command was ultimately run successfully with the documented sandbox substitutes.
Hosted CI run [48218117457](https://github.com/jtanori/com/actions/runs/48218117457) passed the full
system verification, dependency audit, migration checks, schema drift, secret scan, issue linkage,
Vercel preview, GitGuardian, and CodeRabbit checks.

### Aggregate gate

`. /tmp/ci-env.sh && LD_LIBRARY_PATH=/tmp/libs/lib npm run verify` completed with exit 0 on
2026-12-09: all 8 gates passed, including 1,354 unit tests, 286 integration tests, the production
build, 66 browser tests plus the intentionally skipped themed case, and the themed override test.
The generated result is in `reports/FINAL_RELEASE_REPORT.md`; sandbox-specific execution notes are
appended there and detailed in `reports/ISS-204-VERIFICATION.md`.
