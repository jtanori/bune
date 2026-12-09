# ISS-204 — Storefront templates, default screens, and slot gaps

- Issue: #110 / ISS-204
- Revision: ISS-204 commit `a228491`, merged through `origin/main` at `ae2fab0` in merge commit `df3a183`
- Runner: Arena sandbox
- Date: 2026-12-09
- Status: VERIFIED locally and in hosted CI ([run 48218117457](https://github.com/jtanori/com/actions/runs/48218117457)); PR [#157](https://github.com/jtanori/com/pull/157)

## Acceptance matrix

| Criterion | Implementation / evidence | Result |
|---|---|---|
| AC-01 — 10 default implementations | `src/components/surfaces/commerce-screen-defaults.tsx` maps every `CommerceScreenName` to `StorefrontTemplate`, `CheckoutTemplate`, or `LegalTemplate`. Integration fixtures render all 10. | PASS |
| AC-02 — every slot used or reserved | `tests/unit/storefront-slot-usage.test.ts` checks comment-stripped source for all 14 names. | PASS |
| AC-03 — PromoBar/CartDrawer slots | Both resolve through `<StoreSlot>` in `src/app/[locale]/layout.tsx`; integration tests register and render overrides. | PASS |
| AC-04 — surface states | `SurfaceStateBoundary` retains `data-surface` for `ready`/`loading`/`empty`/`error`/`unauthorized`; catalog loading and empty routes are wired. | PASS |
| AC-05 — legal/checkout invariants | Existing legal/checkout integration and E2E suites pass; source guards pin statutory identity, draft warnings, `checkoutAction`, and `LegalConsent`. | PASS |
| AC-06 — page budget | Catalog and PDP data loaders were extracted; every localized `page.tsx` is now at most 245 lines. Integration test enforces 250. | PASS |

## Screen implementation matrix

| Screen | Built-in default | Route-authored content / behavior |
|---|---|---|
| `LandingScreen` | `StorefrontTemplate` | Existing landing slots and empty featured region remain the fallback. |
| `CatalogScreen` | `StorefrontTemplate` | Filters, JSON-LD, product-card slot, and empty taxonomy remain route-owned. |
| `ProductDetailScreen` | `StorefrontTemplate` | Server slots plus `ProductDetailClient`; gallery/buy-box/details/booking are split. |
| `CheckoutScreen` | `CheckoutTemplate` | Complete route form, `LegalConsent`, and `checkoutAction` remain the fallback. |
| `OrderConfirmationScreen` | `StorefrontTemplate` | Public deliverable metadata is in props; authorized download actions remain in `children`. |
| `AboutScreen` | `StorefrontTemplate` | Institutional body is populated into `children`. |
| `ContactScreen` | `StorefrontTemplate` | Contact form and honest result states remain in `children`. |
| `FaqScreen` | `StorefrontTemplate` | Translated Q&A and FAQ JSON-LD remain route-owned. |
| `TermsScreen` | `LegalTemplate` | Safe rendered legal content is `children`; warnings stay outside the screen. |
| `PrivacyScreen` | `LegalTemplate` | Safe rendered legal content is `children`; warnings stay outside the screen. |

`CommerceScreen` now passes the fallback to registered overrides as `children` unless the route supplied an explicit children value. This prevents institutional and order overrides from silently dropping bodies or download actions.

## Slot usage report

| Slot | Runtime usage |
|---|---|
| `PromoBar` | `src/app/[locale]/layout.tsx` |
| `Header` | `src/app/[locale]/layout.tsx` |
| `Footer` | `src/app/[locale]/layout.tsx` |
| `CartDrawer` | `src/app/[locale]/layout.tsx` |
| `HeroSection` | `src/app/[locale]/page.tsx` |
| `FeaturedGrid` | `src/app/[locale]/page.tsx` |
| `FeaturedCategories` | `src/app/[locale]/page.tsx` |
| `TrustStrip` | `src/app/[locale]/page.tsx` |
| `BrandStory` | `src/app/[locale]/page.tsx` |
| `FaqPreview` | `src/app/[locale]/page.tsx` |
| `NewsletterSection` | `src/app/[locale]/page.tsx` |
| `ProductCard` | `src/app/[locale]/catalog/page.tsx` |
| `PdpMediaGallery` | `src/app/[locale]/products/[slug]/page.tsx` |
| `BookingSlotPicker` | `src/app/[locale]/products/[slug]/page.tsx` |

## Commands and results

### Static and unit gates

```text
$ npm run typecheck
> tsc --noEmit
(exit 0)

$ npm run lint
✔ No ESLint warnings or errors

$ npm run catalog:build && npm run catalog:check
[catalog] wrote /home/user/com/docs/specs/COMPONENT-CATALOG.md
[catalog] OK

$ npm run theme:check
Theme CSS is current (75439 bytes; 8106 bytes gzip).

$ npm run test
Test Files  97 passed (97)
Tests       1354 passed (1354)
```

The unit suite retains its two pre-existing React warnings (`invalid` non-boolean attribute and a submit-only `formAction`); neither fails the gate.

### Surface and PDP contracts

```text
$ npx vitest run tests/integration/surfaces
Test Files  1 passed (1)
Tests       34 passed (34)

$ npx vitest run tests/unit/pdp-split.test.tsx
Test Files  1 passed (1)
Tests       5 passed (5)
```

### Integration gate

Environment: real embedded PostgreSQL 19 on `localhost:5433`, s3rver on `9002`, and the repository's HTTP Mailpit stub on `8026`.

```text
$ . /tmp/ci-env.sh && npm run test:integration
Test Files  51 passed (51)
Tests       286 passed (286)
```

This includes the existing checkout-consent, checkout, legal-document, legal-release, payment, catalog, and storefront surface suites.

### Production build

```text
$ . /tmp/ci-env.sh && npm run build
✓ Compiled successfully
✓ Generating static pages (22/22)
(exit 0)
```

### Browser gates

Browser: Chromium `158.0.8127.0` supplied by `@sparticuz/chromium`; server: production `next start` on port 3000.

```text
$ . /tmp/ci-env.sh && LD_LIBRARY_PATH=/tmp/libs/lib \
  npx playwright test --config=playwright.local.config.ts
66 passed, 1 skipped (theme-override requires THEME_PACKS)

$ . /tmp/ci-env.sh && THEME_PACKS=atelier-sample \
  LD_LIBRARY_PATH=/tmp/libs/lib npx playwright test \
  --config=playwright.local.config.ts tests/e2e/theme-override.spec.ts
1 passed
```

The first full browser attempt had one unrelated admin pagination strict-mode failure caused by a transient duplicate streamed footer. The test passed immediately in isolation and the complete rerun was green. The required checkout, legal, storefront, PDP, catalog, fallback-theme, and themed-override journeys all passed.

## Legal/checkout invariant evidence

- `checkout-consent.spec.ts`: PASS — missing consent is rejected after browser validation is bypassed.
- `checkout-journey.spec.ts`: PASS — checkout lands on order confirmation.
- `checkout-payment-states.spec.ts`: PASS — translated failure/pending/not-configured states remain retryable.
- `legal-pages.spec.ts`: PASS — all six documents in both locales, draft status, footer links, and cookie preferences.
- `legal-owner.spec.ts`: PASS — review/edit/withdraw/restore does not silently republish.
- `legal-outage.spec.ts`: PASS — statutory disclosure remains visible during a cold-start legal failure.
- Integration checkout/legal suites: PASS — 286/286 integration tests.

## Limitations

- The sandbox uses PostgreSQL 19 rather than CI's PostgreSQL 16.
- s3rver is S3-compatible but is not MinIO or cloud-provider parity.
- The Mailpit endpoint is the repository's HTTP-only test stub, not real Mailpit or SMTP.
- Chromium is the npm-distributed fallback, not CI's Playwright-managed binary.
- No whole-UI WCAG conformance or visual regression claim is made.
- The aggregate command `. /tmp/ci-env.sh && LD_LIBRARY_PATH=/tmp/libs/lib npm run verify` passed all 8 gates both before and after merging `origin/main` (`c9dab8d`). The default Playwright cache was pointed at the same npm-distributed Chromium and npm-packaged FFmpeg used above. The first aggregate attempt stopped at Gate 6 because FFmpeg was missing (66 browser setup failures); provisioning the binary and rerunning produced a clean 66-pass/1-skipped browser gate, followed by a passing themed override gate. The post-merge run is the final recorded result.
