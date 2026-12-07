# ISS-204 — Storefront templates, default screens, and slot gaps

- **Epic:** EPIC-014
- **Source:** DS-M02, DS-M03, DS-H02
- **GitHub**: #110
- **Status**: Backlog (blocked) — depends on ISS-203 (template patterns) in addition to ISS-200/201. Storefront surfaces must match the admin template vocabulary rather than invent a second one. Released when ISS-203 merges.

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
