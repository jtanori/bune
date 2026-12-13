# Bune.mx — Lite storefront first

**Stage 1 · brief of 2026-12-11 · implemented locally, changes required.** This replaces the
previous nine-step launch sequence. Release only Lite after review. Campaign management, Gemini
and bespoke PDP/contact redesigns are not Lite prerequisites. Keep Stage 2 on hold until L6.

**Release blocked; no production deployment.** Three [commerce blockers](#pending-lite-fixes) remain in
Bune: [currency mismatch (F01)](#upstream-currency-dependency), cart synchronization (F02) and
orders for inactive variants (R04). The [current Bune batch](#bune-only-review-batch-after-36)
addresses the catalog snapshot, unsupported copy, interaction states, focus and phone layout.
It preserves the [earlier regressions](#bune-only-regression-batch) and the booking fixture fix
from Bune #28. Neither batch clears the commerce blockers or the [payment and integration risks](#integration-preview).

## 1. Lite contract

L1–L5 are local acceptance checks. Review reopened L1–L3 and L5; L4 covers display ranking only,
not checkout currency. L6 requires owner review and production evidence.

- [ ] **L1 — Global system.** Ship `bune-retail` by default. In this deployment it wins over
      conflicting `commerce_theme` cookies on all localized routes, server and client. Keep valid
      mode and density preferences, other pack support and an explicit `THEME_PACKS=none` fallback.
      Retain the shared header, legal identity, permission checks, consent, cart and status behavior.
- [ ] **L2 — One setting.** Under Admin → Operations → Configuration → Business, a user with `settings:manage`
      can search for and choose **one** eligible product for both locales or return to Automatic.
      Use an audited, validated `storefront.heroProductId` in `app_settings.configuration`, not
      authored hero copy or a new table. Do not change unrelated settings. Reject stale/invalid
      writes; a repeat is a no-op. Changing the selection needs no release.
- [ ] **L3 — Live hero.** On each fresh request use the selection, even outside the grid. If absent,
      malformed, archived, unavailable or removed, use the first ranked product. Use its title,
      description, photo, current price, valid comparison and current localized PDP link. Missing
      photos get neutral artwork, not a different product. With no eligible product show a localized
      heading and catalog link; the grid retains its explicit empty state.
- [x] **L4 — Largest saving, not percentage.** Use a public product's active, in-stock catalog
      display variant. Rank **before** limiting to four by `max(0, compareAt − price)` in integer
      minor units, then newest product and stable ID descending. Null, equal and lower comparisons
      are zero and never advertised as a sale. Use one currency per grid: prefer MXN for this store,
      otherwise the first eligible currency in deterministic code order. Do not convert, mix, choose
      by locale or let a manual hero reorder the grid. No change to catalog filters, checkout
      transactions, prices, inventory or provider selection. No per-row queries.
- [ ] **L5 — Landing.** Match S1's hierarchy and S4's visual roles with the current `HeroSection`,
      `TrustStrip`, `FeaturedGrid`, `ProductCardSlotFallback`, `BrandStory`, `FaqPreview` and
      `NewsletterSection`. Use the trust row once before products. Reserve `FeaturedCategories`
      without a sample banner or gap. No carousel, second tile, temporary campaign controls or
      unverified promises. The actions open real destinations; item options stay on the PDP.
- [ ] **L6 — Release gate.** Check both languages, desktop/mobile, dark and compact, public and
      admin flows, rollback and all automated gates. Record owner visual review, approved catalog
      media, release SHA and production smoke evidence **before** opening Stage 2 planning.

**Ownership.** The locale layout and typed slots own presentation. The dynamic route projects
public fields from catalog/settings services; the pack never fetches, authorizes or handles money.
Reuse `AdminFilterBar`, `SettingsForm`, `Field`, `Select`, `Button`, `Card`, `Badge` and `Money`.
Use an image component only for the shared safe photo/decoding fallback absent from the catalog.
Follow [ADR-035](../adr/ADR-035-settings-classification-and-runtime-configuration.md),
[the component guide](../guides/DESIGN-SYSTEM-CONTRIBUTING.md) and the
[catalog contract](../domains/catalog-inventory.md).

[Visual references and measurements](./BUNE-RETAIL-VISUAL-SPEC.md#11-new-storefront-references-2026-12-11)
· [S4 role mapping](./BUNE-RETAIL-VISUAL-SPEC.md#112-design-board-and-role-mapping) ·
[Earlier HTML proposal](./BENU-RETAIL-THEME-IMPLEMENTATION-PLAN.md)

## 2. Landing comparison

**Observed.** The y ranges below compare the 1024×1536 S1 bitmap with the original `77ba4d5` local build
at a 1024×1536 CSS viewport, Bune active, Spanish, light, signed out. They are approximate
boundaries from the top of each page, **not** source CSS, target heights or evidence about the live
store's inventory. The last column is the intended adaptation, not a transcription.

| S1 y      | Base y    | Adaptation for Bune.mx                                                                                                |
| --------- | --------- | --------------------------------------------------------------------------------------------------------------------- |
| 0–66      | 0–109     | Slim ink announcement when meaningful, compact white sticky navigation, active underline, real utilities.             |
| 66–353    | 109–730   | Full-bleed pale waves, floating subject and dark headline. Replace the framed TV on ink.                              |
| 353–414   | Absent    | Short horizontal icon/label benefits from available facts **before** products.                                        |
| 414–706   | 730–1253  | Blue eyebrow, heading, catalog link, up to four pale photo cards and aligned ink actions. Original first card: y=883. |
| 706–906   | 1253–1698 | Omit both sample tiles. Banner assignment belongs to Stage 2.                                                         |
| 906–1066  | 1698–2420 | Keep the single functional trust row above the grid, not a repeat or an engineering pitch.                            |
| 1066–1151 | 2420–2844 | Inset inverse story with a real link, not a new gift offer.                                                           |
| 1151–1301 | 2844–3355 | Intro left, initially collapsed FAQ right. Only as many answers as the site supports.                                 |
| 1301–1362 | 3355–3641 | Horizontal tinted signup strip with explicit required consent, even if taller than S1.                                |
| 1362–1536 | 3641–4099 | Compact inverse footer, configured links, real legal identity and cookie controls; no payment badges.                 |

**Inferred.** The main rail spans x≈62–962 (88% of S1). The art reaches the viewport edges. The
subject fills most of the band height but only about a quarter of the page width. Product cards are
nearly square (≈216×222). A 4,099 px seeded page and a 1,536 px bitmap are not two measurements of the same
content.

**Visual review targets.** Use short approved Spanish copy, four representative products with photos. Also test long copy, missing media and an empty catalog.

- **1024×1536:** start with 64 px gutters, 12–16 px card gaps, 24–32 px section gaps and a 290–350
  px hero **before** benefits. Aim for two headline lines, first product photos by y≈580 and four
  card actions by y≈900. Review a miss with a crop, typography and spacing comparison. Do not clip
  copy, shrink touch targets or hide consent to pass a measurement.
- **1440×900:** aligned inner rail around 1280 px, two-column opening, four cards when available. **768×1024:** compact menu, two-up benefits and cards. **390×844:** text and actions before art, wrap benefits; use one product column if two
  compromise prices or labels. Stack FAQ, forms and footer.
- **Unknown:** no mobile, dark, expanded, loading or error screenshots were supplied. Treat these as
  design and accessibility decisions to check, not a promise of pixel parity. No fixed page height,
  screenshot-as-page, CSS scaling or unapproved use of embedded assets.

### Lite measurements

**Earlier four-product comparison, before the phone and hero adjustments after #36.** See the
[updated geometry checks](./BUNE-RETAIL-VISUAL-SPEC.md#113-lite-implementation-and-comparison)
for the new long-content fixture. Do not compare the two document heights as if the contents matched.

Production-mode Next server on 3000, Chromium 158, 1×, logged out, essential cookies only,
`es-MX`, light/comfortable. A separate disposable database had four in-stock MXN products with
owned test uploads. Automatic selected the headphones (2,499 vs 3,699 pesos). The four savings
were 1,200, 900, 600 and 300 pesos. These records and generated photos are not in the release.

| CSS viewport | Hero y / height | First card x / y / width | Columns | First action y | Document height |
| ------------ | --------------- | ------------------------ | ------- | -------------- | --------------- |
| 1024×1536    | 78 / 320        | 64 / 541 / 212           | 4       | 757            | 1586            |
| 1440×900     | 78 / 368        | 80 / 611 / 305           | 4       | 883            | 1740            |
| 768×1024     | 78 / 296        | 32 / 564 / 344           | 2       | 855            | 2116            |
| 390×844      | 77 / 518        | 16 / 812 / 173           | 2       | 1022           | 2760            |
| 320×720      | 77 / 538        | 16 / 849 / 288           | 1       | 1104           | 3709            |

At 1024 px the heading uses two lines, the benefits occupy y=398–458 and the first photo starts
at y=582. The cards are 269 px tall vs ≈222 in S1: a reserved photo area, actual prices, stock
labels and a 40 px action take priority over the reference height. Story starts at y=838, FAQ at
954, signup at 1139 and footer at 1257. No extra banner gap. These are observations, not size rules.

**Rechecked after #36.** A separate `es-MX` light/comfortable comparison used four short titles
(“Audífonos Bluetooth” first), the same savings and real uploads of a solid 16×12 test PNG, **not**
merchant media. At 1024 px the hero was 320 px high with two headline lines. The first photo
started at y=582; all four card actions started at y=757. Columns at 320/390/768/1024/1440 were
1/2/2/4/4. The 320 and 390 px page heights were 3761 and 2897 respectively. No root overflow.

Repeat in a separate test catalog via [the admin product editor](../specs/ADMIN_SPEC.md). Upload
representative images and use short titles. Wait for streaming, `document.fonts.ready` and image
decode. Measure `getBoundingClientRect()` for `[data-testid=home-hero]`, `[data-slot=product-card]`
and its first `img`/last `span` at scroll zero. Record `scrollWidth - clientWidth` on the root.
See [visual decisions](./BUNE-RETAIL-VISUAL-SPEC.md#113-lite-implementation-and-comparison).

## 3. Verification and rollout

### Pending Lite fixes

**Upstream review · runner snapshot 2026-12-13 UTC.** [Bune #24](https://github.com/jtanori/bune/pull/24)
brought in core `50ea5f1` (`77ba4d5`). [Bune #28](https://github.com/jtanori/bune/pull/28)
advanced Bune `main` to `a001a65` with [core f600c19](https://github.com/jtanori/com/commit/f600c192f461841cb853dea78d0773b8c4db25c8).
The draft took **Bune's base** at `1b559c8`, not a separate starter upgrade. The generated component
catalog was rebuilt from the combined manifest, preserving the import wizard and Lite entries.

This batch incorporates Bune `main` through [#36](https://github.com/jtanori/bune/pull/36)
(`c45bd6e`), including local DB isolation (#31), path-style CORS (#32) and release safeguards
(#34/#36). The [successful base release](https://github.com/jtanori/bune/actions/runs/49069912308)
was **not** a Lite deployment. [Shared fixes #275](https://github.com/jtanori/com/issues/275),
[currency #276](https://github.com/jtanori/com/issues/276) and [categories #282](https://github.com/jtanori/com/issues/282)
remain open. Neither proposed upstream PR is in this batch. See the [updated preview](#integration-preview).

**Do not duplicate the shared fixes.** The revised #275 now includes HIGH-06 through HIGH-09,
the F02 checks under HIGH-02 and the shared R05 checks. Use core for those fixes and F01.
**Planned** means an open acceptance criterion, not a merged change. The checkboxes below record
**Bune acceptance**: recheck the linked issues at upgrade, then record the released tag, integrated
Bune SHA and regression results. Keep the Lite-specific work below even when the shared fix lands.

| Lite item                 | Upstream coverage                                                                  | Bune status and remaining work                                              |
| ------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| F01 · Currency            | **Open PR** · #276 → #280                                                          | Integrate and verify the [MXN journey](#upstream-currency-dependency).      |
| F02 · Cart drawer         | **Planned** · #275 HIGH-02 + F02 criteria; #280 excludes reconciliation            | Verify customized lines, failures, rapid edits and reload against checkout. |
| R04 · Inactive variants   | **Planned** · #275 HIGH-06; #280 only checks at add-to-cart                        | Verify rejection before add and after deactivation in an existing cart.     |
| F05 · Image IDs           | **Planned** · #275 HIGH-07 extends the storage work shipped in [#148]              | Check existing mixed-case keys on the Lite hero, cards and gallery.         |
| F06 · Blank titles        | **Planned** · #275 HIGH-08 covers shared writes and the core featured query        | Lite reads verified. Retest shared writes after integration.                |
| R03 · Country input       | **Planned** · #275 HIGH-09 ([F-S05], not R-03)                                     | Verify rejection and field recovery in both locales.                        |
| R05 · Storefront facts    | **Shared work planned** · #275 HIGH-04/MED-04; [#146] shipped empty states         | Neutral copy and links verified; merchant and policy review pending.        |
| F03 · Stale hero saves    | **Related plan** · #275 HIGH-03 covers shared settings conflicts                   | Prevent stale saves after a hero reset. Verify retries and audit entries.   |
| F04 · Font caching        | **Bune only** · #275 defers branded fonts                                          | Verified locally: five hashed URLs, including a warm-cache test.            |
| R01 · Hero races          | **Bune only**                                                                      | Verified locally: both commit orders for archive and stock depletion.       |
| R02 · Hero read failure   | **Related plan** · #275 HIGH-03 addresses failed editor reads                      | Verified locally: public fallback and no editable guessed defaults.         |
| R07 · Lite test isolation | **Bune only**                                                                      | Verified locally: disposable app, catalog and media per worker.             |
| R06 · Image withdrawal    | **Partial** · origin checks exist; [#83] covers caching, not a withdrawal deadline | Agree and test the cached-image withdrawal window.                          |
| C01 · Category query      | **Retained** · [#176]                                                              | No change now. Reassess after MED-04 only if measurements justify it.       |
| C02 · Duplicate cards     | **Follow-up only** · [#5] acknowledged the legacy card                             | Lite already shares a fallback. Review the old component separately.        |

[#148]: https://github.com/jtanori/com/issues/148#issuecomment-7538121464
[F-S05]: https://github.com/jtanori/com/blob/64cec39cbb9c71ab6072b001d17c844f3b3ed1dd/docs/planning/STOREFRONT-AUDIT.md#L214-L217
[#146]: https://github.com/jtanori/com/issues/146
[#83]: https://github.com/jtanori/com/issues/83
[#176]: https://github.com/jtanori/com/issues/176
[#5]: https://github.com/jtanori/com/issues/5#issuecomment-7375457533

#### Integration preview

**Text comparison only, not an upgrade.** Using core `f600c19` as the ancestor, compare the
candidate with each upstream head separately. Count shared paths against Bune `c45bd6e` for
Lite alone, then against core for the whole fork. Run `git merge-file -p <Bune> <ancestor> <PR>`
on temporary copies of the shared files. Counts below supersede the old `fd168b1` comparison.

| Open upstream PR | Paths | Shared with Lite / whole fork | Flagged files / regions | Hosted result at reviewed head |
| --- | ---: | ---: | ---: | --- |
| [#280](https://github.com/jtanori/com/pull/280) · `f836d2e` | 147 | 30 / 36 | 14 / 26 | [Gate 6 failed](https://github.com/jtanori/com/actions/runs/49085284677/job/150989190996); changes requested |
| [#283](https://github.com/jtanori/com/pull/283) · `b47c3ff` | 83 | 12 / 17 | 2 / 8 | [Gate 3 failed](https://github.com/jtanori/com/actions/runs/49105085268/job/151051743738); changes requested |

- **Currency:** flags the generated catalog, page and theming specs, both message files, localized
  layout, home, cart and checkout, product card slot, promo bar, policy, catalog browse and slot
  contracts. Rebuild the catalog from the integrated manifest. Preserve the theme pin, consent,
  hero projections and legal identity. Target the correct disposable DB: #280's workflow SQL
  uses `commerce`, not Bune's `commerce_bune`. A clean textual merge does not make that safe.
- **Categories:** the revised head flags the localized home page (seven regions) and
  `tests/e2e/product-visibility-no-redeploy.spec.ts` (one). Keep active categories before the limit,
  localized names and the empty banner slot. Test both category selection and savings-based placement
  in the configured currency. [The upstream theme fixture](https://github.com/jtanori/com/blob/b47c3ff99335104a476f611da7c1c8de55b77b11/tests/e2e/theme-override.spec.ts#L47-L73)
  now assigns a category. Lite's `tests/e2e/helpers/storefront-lite-app.ts:88` and
  `tests/integration/storefront-featured.test.ts:78,165` still omit it and would fail under
  [the NOT NULL contract](https://github.com/jtanori/com/blob/b47c3ff99335104a476f611da7c1c8de55b77b11/drizzle/0024_require_product_category.sql#L20-L27).
  Review the reactivation of referenced categories before publishing.
- **Migration order:** the two upstream PRs share 39 paths, including snapshots and the journal.
  Both propose migrations 0023 and 0024 with different meanings. Require one ordered, released
  migration chain upstream.
- **Payment checks before acceptance:** Bune's `modules/payments/stripe.ts:133–153` and
  `modules/payments/service.ts:242–260` can interpret session completion as payment without
  requiring paid status. The same risk appears in [#280's adapter](https://github.com/jtanori/com/blob/f836d2e6b4824f3c691a36667943c940228d887f/src/modules/payments/stripe.ts#L220-L250).
  Also reconcile [booking cancellation](https://github.com/jtanori/com/blob/f836d2e6b4824f3c691a36667943c940228d887f/src/modules/booking/service.ts#L608-L648)
  against concurrent settlement in #280. These are static findings, not a diagnosis of a CI
  failure, payment sandbox results or permission to modify shared services here.
- **Bune follow-ups, not in this batch:** BUNE-09 (F03) needs the settings revision from HIGH-03;
  BUNE-10 must adopt configured currency before the rank limit after #280, not infer it from locale;
  BUNE-11 (R06) needs an owner-approved withdrawal window and cache tests; BUNE-12 needs owner
  approval for the mark, legal identity, claims and actual product media. Repeat the preview and
  regression checks against released code, not either proposal.

#### Bune-only review batch after #36

Scope for [draft #27](https://github.com/jtanori/bune/pull/27), following `6416e33`:

- **BUNE-07:** incorporate Bune `main` (`c45bd6e`). Preserve the deployment pin, explicit `none`,
  mode/density, local E2E database selection and the base's release safeguards.
- **BUNE-01:** read the grid and any eligible manual hero from one PostgreSQL snapshot. Exercise
  concurrent restock, withdrawal, archive and price changes without altering L4 or adding N+1 reads.
- **BUNE-02:** use neutral English and Mexican Spanish copy on the fallback, in metadata, About and
  the footer. Remove the static TV destination. Distinguish no offers from no published products.
- **BUNE-03/04/05:** check both inverse actions in normal, hover, pressed and keyboard focus states;
  restore focus on preferences dismissal and save, including when the banner disappears; stack
  footer groups and newsletter controls on phones. Preserve legal identity and explicit consent.
- **BUNE-06/08:** extend isolated regressions and record the base sync, open upstream dependencies
  and verification evidence. No shared commerce, category, settings-write or Stage 2 implementation.

Use the [sandbox procedure](../guides/SANDBOX-TOOLCHAINS.md#bune-lite-storefront-checks) without
Docker: Node 20, disposable PostgreSQL 16 on 55434 (runtime, direct and E2E URLs), standalone
MinIO 19002 and Mailpit HTTP 8026, production Next on 3000/3100 and Chromium 158. Run the affected
Vitest and Playwright suites, audits, then `npm run verify` and hosted CI. Confirm no worker data
leaks. These checks cannot certify Compose, SMTP, live payments or owner approval.
See [results after #36](#draft-after-bune-36).

#### Bune-only regression batch

[Draft PR #27](https://github.com/jtanori/bune/pull/27) · follow-up to `47b105a`. The Lite changes
version the five font URLs, handle public pin read failures and exclude blank titles from the fork's
offer query. No further changes to the shared settings writer, product write schemas, checkout or
booking. The full draft still includes the original admin selection and layout changes.

**Verified locally after #28.** With the [sandbox services](../guides/SANDBOX-TOOLCHAINS.md#bune-lite-storefront-checks),
run from the repo root with `THEME_PACKS` unset:

```sh
./node_modules/.bin/vitest run tests/integration/storefront-featured.test.ts tests/integration/catalog-storefront.test.ts tests/integration/settings-configuration.test.ts --reporter=verbose
npm run build
./node_modules/.bin/playwright test tests/e2e/storefront-lite.spec.ts tests/e2e/storefront-lite-fonts.spec.ts --repeat-each=2 --workers=2 --retries=0 --reporter=list
```

- **62/62 PostgreSQL tests** on both Node 20 and 22, including [16 Lite cases](../../tests/integration/storefront-featured.test.ts).
  The pre-sync run was 54/54. Before the fixes a tab-only title was selectable and the missing
  settings table raised `42P01`. Both new cases failed, then passed with the fixes. The build passed.
- **12/12 Chromium checks** (six twice, no retries). The [storefront journeys](../../tests/e2e/storefront-lite.spec.ts)
  and [font checks](../../tests/e2e/storefront-lite-fonts.spec.ts) ran with a separate local control
  store configured for the default app. It had another editor's pin, a better MXN offer, an
  unrelated budget and a sentinel upload. The old journey failed on that pin. The new one left
  those rows and bytes unchanged on both S3rver before #28 and MinIO after it. No new sessions,
  audits, leftover databases, app directories or buckets.
- **Separate fault probes, not part of the counts.** Force an exception after upload returns 201
  but before parsing the image ID. The injected first attempt failed, teardown removed the object
  and the retry passed in a fresh worker. For R02, a PostgreSQL view in the test database raised
  `22P02` only on the pin projection, leaving the editor healthy. Both locales went from HTTP 500
  to 200 with Camera (top offer); Lens (pin) returned after recovery. F03 still failed below.

#### Required regression checks

Paths are relative to `src/` unless noted. F01 has its own [preflight](#upstream-currency-dependency).

- [ ] **F02 · Blocker · L1 — Make the drawer reflect the server cart.** The drawer builds
      `variantId::selections` IDs, saves edits locally and swallows server errors
      (`providers/cart-provider.tsx:114–187`). Actions send those IDs to queries on the real
      `cart_items.id` UUID (`app/actions/commerce.ts:66–91`, `modules/cart/service.ts:193–224`).
      On disposable PostgreSQL, removing `variantId::[]` failed with `22P02` and left the line
      in the cart. Require the server's line IDs and totals and reconcile stale session state.
      **Pass:** add two customizations of one variant, change one, remove the other, reload and
      compare drawer, cart and checkout. Repeat with a rejected quantity, transport failure and
      out-of-order edits. Simulate a lost response after commit and verify that retrying does not
      apply the edit twice. Errors must be accessible and localized in both languages.
- [ ] **R04 · Blocker · L1 — Prevent purchases of inactive variants.** Promoted from a review
      check after reproducing both cases in Bune. With three units in stock, deactivate the variant
      either before `cartService.addItem` or between add and `orderService.checkout`. Each case
      created a `pending_payment` order and reserved one unit in an isolated test database. No
      payment was attempted (`modules/cart/service.ts:135–165`, `modules/orders/service.ts:58–86`,
      `modules/inventory/service.ts:27–75`). Active-first display in #275 MED-05 is not a purchase
      check. [ISS-192](https://github.com/jtanori/com/blob/64cec39cbb9c71ab6072b001d17c844f3b3ed1dd/docs/planning/STOREFRONT-AUDIT.md#L555)
      is a roadmap entry, not a dedicated issue.
      **Pass:** verify PDP selection (`app/[locale]/products/[slug]/product-data.ts:13–15,42–51`),
      direct add, quantity increase, guest merge and checkout after deactivation. Reject inactive
      purchases without creating an order, reservation or payment. Keep removal available and
      verify a stocked active control remains purchasable.
- [ ] **F03 · Major · L2 — Prevent a stale hero save from undoing a reset.** The guard compares
      values, not revisions (`modules/settings/service.ts:214–247`). **Failed** in two independent
      PostgreSQL sessions and again with two signed-in admins replaying the original HTTP request.
      Start on Automatic: A pins X, A immediately retries, B resets, A replays the old save. The
      audit counts were **1 → 1 → 2 → 3**; X returned. The unrelated setting was unchanged.
      Coordinate a durable per-selection revision under the same lock with #275 HIGH-03.
      **Pass:** immediate retry adds no audit, the late replay cannot change Automatic and only
      the two intentional changes are audited. Test with two database sessions.
- [x] **F04 · Major · L1/L5 — Version the repaired fonts.** `app/globals.css:10–43` now resolves
      five relative sources to content-hashed URLs. With the one-year immutable policy unchanged
      (`vercel.json:6–15`, repo root), the [warm-cache test](./BUNE-RETAIL-VISUAL-SPEC.md#113-lite-implementation-and-comparison)
      observed five new requests and 78/78 custom glyphs per weight in each locale. No cache clear.
- [ ] **F05 · Major · L3 — Preserve uploads made with uppercase product IDs.** Different spellings
      of one UUID produce different lock keys (`app/api/v1/admin/products/[id]/images/route.ts:137–158`,
      `app/api/v1/admin/products/[id]/images/[imageId]/route.ts:22–30`). The upload key uses the
      supplied spelling (`modules/catalog/image-upload.ts:197–218`); the Lite cover and gallery
      expect the canonical prefix (`modules/catalog/product-display.ts:42–55`,
      `app/[locale]/products/[slug]/page.tsx:86–93`). Normalize IDs before locking and key creation.
      Recognize existing same-product keys without changing case-sensitive object names.
      **Pass:** upload with a mixed-case ID, view on hero/card/PDP and delete it. Race two spellings
      at nine images: one 201, one 422, ten images. Reject mismatched product ownership.
- [ ] **F06 · Major · L3/L5 — Reject visually empty product titles.** Preserve the trimming in
      `app/actions/admin.ts:74,149` and `modules/catalog/import/parser.ts:127–128,657–659`. The shared
      schemas still accept whitespace (`modules/catalog/types.ts:24–25,116`, `app/api/v1/admin/products/route.ts:30`).
      **Verified for Lite reads:** `modules/catalog/featured.ts:25–60` filters before pagination,
      pin validation and ranking. Eight newer, higher-saving blank titles did not displace the
      four valid offers. An all-blank stocked catalog showed the localized fallback in both languages.
      Shared write validation is still pending under #275 HIGH-08.
      **Pass:** test spaces, tabs, newlines and nonbreaking spaces through writes and existing
      records. Invalid rows cannot displace valid offers. Picker, pin, hero and grid agree. With no
      valid titles, show a localized nonblank h1.

### Additional review checks

Record a fix or explicit decision for each before sign-off. R04 is now a [blocker](#required-regression-checks).

- [x] **R01 · Hero races:** both archive and zero stock raced a save in PostgreSQL. An uncommitted
      withdrawal allowed a valid pin and one audit; after commit a fresh read fell back without
      rewriting it. When the withdrawal committed before validation, the waiting save returned
      `invalid`, left Automatic intact and added no audit. The tests observed `pg_blocking_pids`,
      not a fixed delay (`modules/settings/service.ts:224–245`, `modules/catalog/featured.ts:124–175`).
      BUNE-01 separately covers a catalog edit **during** a public read. The setting lookup remains
      independent; the two product projections share one statement.
- [x] **R02 · Hero read failure:** only the public pin lookup falls back to Automatic and logs a
      generic warning once per continuous outage per process. The next request reads again.
      With settings unavailable the warmed editor showed an error and neither form; the saved
      selection returned on recovery (`modules/settings/service.ts:79–111`, `app/[locale]/page.tsx:46–55`,
      `app/[locale]/admin/settings/configuration/page.tsx:61`). This is not a catalog outage fallback.
- [ ] **R03 · Major · Checkout country:** test `M` (schema error), `12` (passes length), `MEX`
      (truncated to `ME`) and blank (defaults to `US`). Accept `mx` as `MX`, but reject invalid
      codes before creating an order. Preserve valid fields and show a localized field error
      (`app/[locale]/checkout/page.tsx:56–86,133–139`, `app/actions/commerce.ts:141–149`,
      `modules/orders/types.ts:3–10`). This is separate from F01.
- [ ] **R05 · Truthful storefront:** the earlier copy check failed: even a sold-out store
      advertised TVs, and the footer category returned zero results. **BUNE-02 verified locally**
      in both languages: neutral fallback, metadata, About and footer with no static TV link.
      The unfiltered catalog distinguishes no products from an out-of-stock product
      (`config/navigation.ts:26–31`, `app/[locale]/page.tsx:33–41,86–91`,
      `tests/e2e/storefront-lite.spec.ts` at repo root). Still obtain merchant review of claims,
      stock, photos and legal publication. Shared policy checks are not replaced by neutral copy.
- [ ] **R06 · Media withdrawal:** warm the public URL and the hero's `currentSrc`, archive, restore,
      then delete the upload. In the local build fresh pages removed the reference and the origin
      returned 404 after both withdrawals. The same optimized URL still returned the identical WebP
      (`200 HIT`, `max-age=14400`). The origin advertises `max-age=3600, stale-while-revalidate=86400`
      (`app/api/v1/products/[id]/images/[imageId]/route.ts:20–59`). Agree and test a withdrawal
      window; these headers are not proof of a production purge or a maximum lifetime.
- [x] **R07 · Test isolation:** the [worker fixture](../../tests/e2e/helpers/storefront-lite-app.ts)
      combines the existing isolated Next/database fixture with a local random bucket. No shared
      pin cleanup. [Repeat and interrupted-upload checks](#bune-only-regression-batch) passed.

**Nonblocking cleanup.** C01: keep the category data for `LandingScreen` consumers
(`app/[locale]/page.tsx:46–55,154–164`). C02: home and catalog already use `ProductCardSlotFallback`
(`app/[locale]/page.tsx:132`, `app/[locale]/catalog/page.tsx:146–150`). Check remaining consumers
and the component manifest (`components/ui/manifest.ts:242–250`) before retiring the legacy card
`components/catalog/product-card.tsx`.

### Upstream currency dependency

**F01 · Blocker · In progress upstream.** [PR #280](https://github.com/jtanori/com/pull/280)
addresses [#276](https://github.com/jtanori/com/issues/276). Do not duplicate that work in Bune.
An open PR is not a released fix, and its currency checks do not close F02 or R04.

**Failed preflight: MXN product → USD cart.** Reproduced locally without placing an order or
calling a payment provider. Open a fresh guest session with a 249900-minor-unit MXN item. Add it
from its PDP. The Spanish line shows `$2,499.00`, but both the cart and checkout show a subtotal
of `USD 2,499.00`. PostgreSQL confirmed `product_variants.currency=MXN` and `carts.currency=USD`.
This also happens with **no other currencies** in the catalog. The existing guest cart creation,
drawer, order and adapter paths are described in [cart currency preflight](../domains/payments.md#cart-currency-preflight).
The ranking is display-only. It does not fix this. Resolve and verify the currency contract separately
before selling MXN products; multiplying or relabelling the amount in a theme is not a fix.

- [ ] Record the upstream fix and released tag/SHA when available. Review migrations and overlapping
      changes to the landing page, cart and checkout. Follow the [starter upgrade guide](../guides/STARTER-UPGRADES.md).
- [ ] On the integrated Bune build, repeat the fresh MXN journey in both locales and verify guest
      and signed-in flows, customized lines, stale carts, merges and mixed-currency rejection.
      Compare currency and integer amounts through drawer, cart, checkout, stored order and the
      authorized provider sandbox. Account for shipping and taxes. Do not make a live charge.
- [ ] Attach the Bune SHA, regression results and redacted sandbox evidence. Recheck F02 and R04 separately.

### Local verification record

#### Draft after Bune #36

**BUNE-07 · base sync.** `6416e33` and `c45bd6e` shared six changed paths from `a001a65`.
Only `tests/e2e/theme-token-contract.spec.ts` conflicted. Kept the deployment pin, conflicting
cookie, mode/density and explicit `none` assertions. The [pre-fix baseline](./BASELINE.md) passed
all nine stages with a test DB explicitly set. A separate shell check caught two failures that
setup masked: without an exported E2E URL, the stock env template stopped Gate 6b at `grep`;
exporting only the runtime URL could send Next to a different DB from the fixtures.
`scripts/theming/e2e-packs.sh` now resolves the worker guard before launching the server.

**Reproduction.** Use the [standalone setup](../guides/SANDBOX-TOOLCHAINS.md#bune-lite-storefront-checks)
above. Use only a dedicated test store. Keep `THEME_PACKS` unset for the default build.

```sh
npx vitest run tests/integration/{storefront-featured,catalog-storefront,settings-configuration}.test.ts --reporter=verbose
npx vitest run tests/unit/{e2e-db-target,db-urls,theme-activation}.test.ts tests/integration/storefront-featured.test.ts --reporter=verbose
npm run build
npx playwright test tests/e2e/storefront-lite*.spec.ts --repeat-each=2 --workers=2 --retries=0 --reporter=list
DATABASE_URL=postgres://127.0.0.1:1/unreachable DATABASE_URL_UNPOOLED=postgres://127.0.0.1:1/other npm run test:e2e:theme:screens
```

- **BUNE-01:** the four [snapshot tests](../../tests/integration/storefront-featured.test.ts)
  failed before the change. With the reader paused after snapshot acquisition, a second session
  committed a restock, depletion, archive or price cut. The updated query returned the pre-edit
  grid and hero in one statement; the next request saw the edit. First group above: **66/66**;
  second group: **43/43**, including 20 Lite cases. Counts overlap. An uppercase in-grid UUID at
  the tie boundary does not duplicate a card. The settings write/replay limit remains.
- **BUNE-02–06:** [journeys](../../tests/e2e/storefront-lite.spec.ts), [visual checks](../../tests/e2e/storefront-lite-visual.spec.ts)
  and [fonts](../../tests/e2e/storefront-lite-fonts.spec.ts) passed **18/18**, two workers, no retries.
  Reproduced the unsupported English metadata, focus loss on Save, low pressed contrast and
  overlapping saving before correction. [Measurements](./BUNE-RETAIL-VISUAL-SPEC.md#113-lite-implementation-and-comparison)
  include the five widths, long Spanish copy, actual upload and unavailable object. Before/after
  fingerprints matched for shared settings, audits, users, sessions, products, variants, images,
  inventory and default bucket listings. No worker databases, app directories or buckets remained.
- **BUNE-07/08:** a temporary shell probe stopped before startup. The stock template and runtime-only
  export resolved to `commerce_bune_test`, the explicit local override won, and a nonlocal URL was
  rejected. The last command used real services with the explicit test URL and deliberately
  unreachable runtime/direct URLs. **16 passed**, three pack-specific skips, unchanged control data.

**Final local gate · Verified.** `npm run verify` exited **0** on the batch above, runner
`2026-12-13 11:35:50–11:40:13 UTC`. Only documentation changed after this gate. Same Node 20.20.2,
PostgreSQL 16.16, MinIO, Mailpit HTTP and Chromium 158 as the [baseline](./BASELINE.md). Each
stage ran once. The two generated reports matched with nine PASS rows; restored the historical
report. Unlike the isolated Lite repeat, the full suite wrote to the disposable test store
(products: 36 → 69; objects in the default bucket: 6 → 12). No Lite worker database, app directory
or bucket remained.

| Gate | Local result |
| --- | --- |
| 1, 2, 2b, 2c | Typecheck, lint, catalog and generated theme CSS passed. Design audit: no new errors, two size warnings. |
| 3, 4 | 1,956 unit tests in 155 files; 533 integration tests in 74 files, including 20 Lite cases. |
| 5, 6 | Production build. Chromium: 118 passed including all nine Lite tests, three pack-specific skips. |
| 6b | `none` 13 passed, `atelier-sample` 1 passed / 2 skipped, `editorial-reference` 2 passed / 1 skipped. The pack cases ran in their applicable modes. No retries reported. |

`npm run audit:settings` and `npm run evidence:check` passed with ten unclassified reads and ten
local provenance warnings respectively (nine tracked records plus one untracked review document).
`npm run theme:import -- src/themes/packs/bune-retail/index.tsx` validated v1.1.0. The ordinary
`npm run doctor` **failed** six checks even with the alternate services: Docker CLI and daemon,
`.env.local`, both standard PostgreSQL probes and MinIO 9002. Mailpit 8026 responded. No Compose,
SMTP, authorized payment sandbox, owner review, production smoke or rollback claim.

**Adversarial checks outside the passing suites · Failed.** On the new batch in another migrated,
test-owned PostgreSQL database the F01 guest line was MXN 249900 and the cart USD 249900. F02
synthetic removal still raised `22P02` and retained the line. R04 still produced `pending_payment`
with 2 available / 1 reserved both before and after add; zero payment rows. Two sessions reproduced
F03 (`1 → 1 → 2 → 3`, unrelated setting unchanged). F05's mixed-case key yielded no cover;
F06's shared create/update schemas accepted a whitespace title and R03's address schema accepted
`12`. A separate R06 browser recheck returned origin 404/200/404 on archive/restore/delete, but
identical bytes at the warmed optimized URL (`200 HIT`, `max-age=14400`) throughout. These are
local service, schema and cache checks, not live charges or production evidence.

#### Draft after Bune #28

**Verified locally · `npm run verify` exited 0.** Runner `2026-12-13 00:47:05–00:51:32 UTC`,
working tree on `1b559c8` (Bune base `a001a65`) with the [follow-up](#bune-only-regression-batch).
Only documentation changed afterward. Each stage ran once. Both reports had the same nine PASS
rows; the tracked historical report was restored. This is not a release approval.

| Gate         | Result                                                                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 2, 2b, 2c | TypeScript, ESLint, catalog and generated theme CSS passed. Design audit: zero new errors, two size warnings.                                       |
| 3, 4         | 1,947 unit tests (153 files) and 529 integration tests (74 files) passed, including all 16 Lite and 7 booking engine cases.                         |
| 5, 6         | Production build passed. Chromium: 115 passed, 3 pack-specific skips, no retries.                                                                   |
| 6b           | `none` 13 passed; `atelier-sample` 1 passed / 2 skipped; `editorial-reference` 2 passed / 1 skipped. Each skipped case ran under its matching pack. |

**Environment.** `npm ci` on the combined lockfile. Full run: Node 20.20.2, npm 10.9.8,
`THEME_PACKS` unset initially, migrated and seeded disposable PostgreSQL 16.16 on 55439,
Chromium 158 (video off), production Next on 3000 and 3100, [standalone MinIO and Mailpit](../guides/SANDBOX-TOOLCHAINS.md#standalone-test-services-for-presigned-uploads-and-mail-capture)
on 19002 and 8026. Earlier targeted runs used Node 22.22.3. Neither stub was running during
full verification. No SMTP delivery, external provider or production verification.

**Additional checks.** `npm run audit:settings` and `npm run evidence:check` passed with nine
unclassified environment reads and nine legacy evidence headers respectively. Next warned about
the middleware convention and the AWS SDK warned about future Node 20 support. After the full
suite, the control database and sentinel were unchanged. Unlike the isolated Lite runs, the
full suite left five test PDFs and one import CSV in the disposable default bucket. No Lite
buckets, uploads or test databases remained.

**Separate defect probes · Failed.** In another disposable database the integrated services still
reproduced F01 (MXN line, USD cart), F02 (invalid synthetic line ID) and R04 (two test orders,
zero payments). The cover lookup missed a mixed-case key (F05). Shared write schemas still
accepted blank titles (F06). The browser probes still reproduced F03, R05 and cached media after
withdrawal (R06). These probes are not part of the passing suite above.

**Standard environment · Failed.** `npm run setup` requires Docker. `npm run doctor` reported six
failures with the alternate services running: Docker CLI and daemon, `.env.local`, both Compose
PostgreSQL checks and MinIO on 9002. Mailpit on 8026 passed.

**Booking regression · integrated and verified with a controlled clock.** The former Gate 4
failure is tracked in [core #270](https://github.com/jtanori/com/issues/270). [Core #268](https://github.com/jtanori/com/pull/268)
(`f9dd797`) removed a midnight availability rule after its test. That
[cleanup in v0.1.8](https://github.com/jtanori/com/blob/64cec39cbb9c71ab6072b001d17c844f3b3ed1dd/tests/integration/booking-engine.test.ts#L185-L196)
is now in [Bune's test](../../tests/integration/booking-engine.test.ts#L185-L196) unchanged. Without it,
00:30–01:00 can be the first available slot without a 01:00 neighbor after the working day ends.

- Compare `47b105a` and `a001a65` copies of `tests/integration/booking-engine.test.ts` against the
  same booking service, each in its own migrated, disposable PostgreSQL database. Use a temporary
  Vitest setup with `vi.setSystemTime(new Date("2026-12-12T23:18:29Z"))` before loading the file.
- **Before:** 6/7, same adjacency failure, one `start_minutes=0` row left. **After:** 7/7, zero
  midnight rules left. The new file also passed 7/7 at simulated 17:01 UTC. This sets only
  the test process's JavaScript clock. The ordinary suite uses real time; a wall-clock run after
  17:00 UTC on the new base is still outstanding. This is separate from Lite's R07.

**Service checks.** `npx vitest run tests/integration/{email,storage,catalog-import-upload}.test.ts`
passed 10/10 including Mailpit `Reply-To` and MinIO's oversized and wrong-type POST rejections.
`npx playwright test tests/e2e/admin-product-import.spec.ts --retries=0` passed 2/2, including
browser upload, preview and commit. The `imports/` lifecycle rule was read back as enabled for
one day; expiry over time was not tested.

#### Original draft checkpoint

**`47b105a` — Failed.** `npm run verify` on the Lite working tree based on
`77ba4d5` again exited **1** at Gate 4 (runner timestamp `2026-12-12 23:18:29 UTC`). Static checks
and all 1,761 unit tests passed; 505/506 integration tests passed. Running only
`npx vitest run tests/integration/booking-engine.test.ts` reproduced the failure at line 208
(6/7 passed). [CI on that commit](https://github.com/jtanori/bune/actions/runs/49040882055/job/150846736038)
failed at the same assertion. The test, booking service and slot generator matched `77ba4d5`.

That checkpoint run did not reach build or browser gates. In the previous documentation pass, after
the same failure, `npm run build` passed independently; `npm run test:e2e` passed 108 (including
both Lite journeys), 3 skipped; `npm run test:e2e:theme:screens` passed 16 across three modes,
3 skipped. This does **not** turn the full run green. Node 22.22.3, disposable
PostgreSQL 16.16 on 55436, Chromium 158, HTTP mail stub and S3rver only. Standard setup and
doctor failed without Docker, `.env.local` and the standard services. No provider or production
verification.

#### Earlier Lite run

**Historical run before adversarial review.** The results below cover the cases exercised, not
all the pending regressions above. `npm run verify` exited **0** on the working tree based on `77ba4d5`
(final runner timestamp `2026-12-12 01:36:49 UTC`, Node 22.22.3, npm 10.9.8). The same nine stages
passed before and after switching both edited admin journeys to the shared local account fixture
(`tests/e2e/helpers/accounts.ts`, guarded by `assertLocalTestDatabase` in the specs). Counts below
are from the final run only. With `THEME_PACKS` initially unset, the script ran each stage once.
Both generated reports had nine matching PASS rows. Logs and test artifacts were temporary; the
tracked historical report was restored.

| Stage        | Local result                                                                                                                                                                       |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 2, 2b, 2c | TypeScript, ESLint, component catalog and generated theme CSS passed. Design audit: no new errors, two existing size warnings.                                                     |
| 3, 4         | 1,761 unit tests (145 files) and 506 PostgreSQL integration tests (73 files) passed.                                                                                               |
| 5, 6         | Production build passed. Chromium on port 3000: 108 passed, 3 explicit pack tests skipped.                                                                                         |
| 6b           | Separate servers on 3100: `none` 13 passed, `atelier-sample` 1 passed / 2 skipped, `editorial-reference` 2 passed / 1 skipped. Each pack-specific test ran in its applicable mode. |

- **L1:** `theme-activation.test.ts`, `theme-token-contract.spec.ts` and `theme-fallback.spec.ts`
  covered the default, conflicting cookies, server HTML, mode/density and pack-off behavior.
- **L2–L4:** [PostgreSQL tests](../../tests/integration/storefront-featured.test.ts) covered
  permissions, conflicts, retries, audit, stock, ordering, ties, currencies and stale selections.
  `catalog-storefront.test.ts` checked query counts. `upgrade-cache-invalidation.test.ts` covered
  malformed submissions, invalidation and the warning after a committed save.
- **L2–L5:** [storefront browser tests](../../tests/e2e/storefront-lite.spec.ts) used independent
  admin and visitor sessions, a fifth product outside the grid, a real upload and removal, an
  archived selection, reset, both locales, keyboard navigation and consent. A 10% reduction saving
  100 pesos ranked ahead of a 90% reduction saving 90 pesos.
- **L5:** In addition to [§2](#2-landing-comparison), the temporary four-product catalog was checked
  with dark/compact preferences, a long unbroken title, missing and failed images, and no eligible
  items. No horizontal document overflow in those checks or the 320 px cart and checkout checks.
  These checks do not constitute design-owner approval or a site-wide accessibility audit.

`npm run theme:import -- src/themes/packs/bune-retail/index.tsx` validated v1.1.0.
`npm run audit:settings` passed with nine existing unclassified environment reads. Next reported the
existing middleware convention deprecation. `npm run doctor` **failed** six standard-stack checks:
Docker and its daemon, `.env.local`, both Compose PostgreSQL probes and MinIO. The local alternatives
below allowed the suite to run; the status page reported degraded email. No SMTP, MinIO, payment
provider, hosted CI or production behavior is certified. **L6 remains blocked.**

### Release checklist

Before approval, close F01–F06 and R04 with Bune regression evidence, resolve the remaining
[review checks](#additional-review-checks) and repeat the adversarial review on the actual release
diff. Include new files; a comparison of commits omits uncommitted changes. C01/C02 do not gate Lite.

1. Follow the [sandbox guide](../guides/SANDBOX-TOOLCHAINS.md). Prefer Docker PostgreSQL 16
   on **5434** (`commerce_bune` for development, `commerce_bune_test` for local E2E), MinIO 9002
   and Mailpit 8026/1026. Record the actual services used for each run. Do not use
   S3rver to certify upload policies or the HTTP stub to certify Mailpit. Use a production Next
   build on 3000 and check `/api/health`.
2. Start with an isolated seeded test store, Automatic selected and no provider credentials.
   Run unit, PostgreSQL and browser tests for L1–L5, including real anonymous requests after admin
   changes, invalidation, single-currency savings, ties, stock changes and query counts. Run
   `npm run audit:settings`, `npm run catalog:check`, `npm run theme:check`,
   `npm run audit:design-system -- --error` and `npm run verify`. Record failures separately.
3. Inspect the reference widths with representative photos, missing media, long names, both modes,
   keyboard, signup consent and mobile navigation. Obtain owner review for the new composition.
4. Use the existing [production release process](../operations/DEPLOYMENT.md). Confirm the actual
   remote pack selection, public products/stock, correct currency, merchant-approved images, visible
   legal information and no demo data. Smoke-test both locales, authenticated selection/reset,
   public PDP links and anonymous responses after the release. Record URL, SHA, reviewer, time and
   smoke results. No production changes are authorized by this brief.
5. Roll back selection via Automatic. For a pack rollback set `THEME_PACKS=none` and restart/redeploy;
   this does not undo shared content, components or offer ranking. Restore the previous build to
   roll back Lite completely. No destructive setting or catalog cleanup is required.

## 4. After Lite is live — backlog only

**Stop here until L6.** The [Gemini creative library proposal and adversarial review](./BUNE-GEMINI-CREATIVE-PLAN.md)
record a possible future source of approved art, not a Lite dependency or an implementation approval.
Revisit it against the released store. At review, [#26](https://github.com/jtanori/bune/issues/26)
covered reusable resource-backed banners. [#25](https://github.com/jtanori/bune/issues/25) still
described a fixed localized hero; reconcile that brief with the resource-backed direction below
before starting the hero editor. Both editors must work without generation.

### Resource-backed hero

Keep Lite's selected product and automatic fallback. Later allow one static feature or an ordered,
accessible carousel of selected resources with full-bleed or theme-container dimensions. One
remaining valid slide needs no carousel UI. No carousel library, content model or width setting in Lite.

### Reusable banner editor

Multiple independently authored banners, one optional `home.afterProducts` placement per locale.
Electronics is a content choice, not a resource or validation rule. Hero slides and banners should
share a typed server-side resource picker/resolver. Start with product and category destinations;
add promotions, offers, campaigns and other types when backed by real records, public eligibility
and destinations. Test a third adapter without changing shared UI, storage format or rendering.
No fake resources or discount engine. Revisit S2/S3 only after the landing review.

## 5. Baseline before Lite (historical)

`npm run setup` and `npm run doctor` failed on the standard stack (Docker unavailable, no local env
file or Compose services). The [sandbox alternative](../guides/SANDBOX-TOOLCHAINS.md) for this
inspection used disposable PostgreSQL 16.16 on 55436, local migrations and standard seeds,
`npm run build` and Playwright-managed `npm run start` on 3000 with Chromium 158. No production data
or credentials. At that baseline the normal PostgreSQL port was 5433, with Mailpit 8026/1026
and MinIO 9002. See the [current port and test DB](#release-checklist). No new provider is needed.
Browser measurements do not verify those integrations.

The existing pack import, generated CSS check, catalog check, design-system audit (zero new errors,
two surface-size warnings) and build passed. The expanded selection below passed **497 tests** in 15
files (including the original 427). `npm run audit:settings` passed with an existing classification
warning including `THEME_PACKS`. The registry then listed 14 admin settings and none for the
hero or banner library. These checks establish the starting point, not the new behavior.

```sh
./node_modules/.bin/vitest run tests/unit/settings-{registry,values,audit}.test.ts tests/unit/settings-form-labels.test.tsx \
  tests/unit/{store-policy,catalog-browse-filters,contact-newsletter-actions}.test.ts \
  tests/unit/{theme-pack,theme-activation,storefront-slot-usage,screen-registry,design-tokens}.test.ts \
  tests/unit/{commerce-screen-defaults,pdp-split}.test.tsx tests/integration/surfaces/storefront-contract.test.tsx
```

**Separate automated browser checks.** After a production build, with fresh servers on 3000:

```sh
THEME_PACKS=bune-retail npx playwright test tests/e2e/{storefront,catalog-sale-attributes,theme-override}.spec.ts
# Historical: unset meant no packs at 77ba4d5. Use THEME_PACKS=none on Lite.
unset THEME_PACKS
npx playwright test tests/e2e/{theme-fallback,theme-token-contract}.spec.ts
```

- **Verified:** 16 passed with Bune active; the two `editorial-reference` paging tests skipped by
  design. All 5 pack-off checks passed. These are targeted checks in addition to the 12 temporary
  visual inspections, not evidence for a future redesigned storefront.

**Full baseline gate: not clean.** An earlier `npm run verify` stopped at 495/496 integration tests
on a disposable `commerce` database (`tests/integration/booking-engine.test.ts:208`, no adjacent
slot). On the follow-up run the primary stages reported 1,748 unit, 496 integration, a successful
production build, 106 default Playwright passes (3 skips) and 3 themed passes across the two
non-Bune packs. The earlier booking failure did not recur; no fix is claimed.

The enclosing baseline command returned 1 even though the script printed success. At `77ba4d5`,
`scripts/verify.sh:104` used backticks in a double-quoted report string and ran E2E a second time.
That report contained 105 passes, 3 skips and **1 failure** at
`tests/e2e/storefront.spec.ts:86` (base revision): neither contact success
nor stored-only was visible on the repeat or retry. One contact bucket reached seven attempts in a
window with a five-attempt limit; rate limiting is plausible, not proven. The Lite branch uses
literal report strings for all nine gates; writing the report must never repeat commands.

The broader checks used the sandbox guide's Mailpit HTTP stub (8026) and S3rver (9002), not real
SMTP or MinIO. The baseline was not a release approval.
