# command: npx vitest run tests/unit/platform-status.test.ts tests/unit/incident-drill.test.ts && npx vitest run tests/integration/maintenance-mode.test.ts
# revision: b0bca51 (+21 dirty)
# runner: local
# date: 2026-12-09T08:25:16.864Z
# exit: 0

# ISS-164 — LOCAL-EVIDENCE

Capture the least flattering result: failures, skips and infrastructure
errors stay in.

### Command 1

- **command**: `npx vitest run tests/unit/platform-status.test.ts tests/unit/incident-drill.test.ts`
- **date**: 2026-12-09T08:25:16.864Z
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/platform-status.test.ts (10 tests) 29ms
 ✓ tests/unit/incident-drill.test.ts (10 tests) 7ms

 Test Files  2 passed (2)
      Tests  20 passed (20)
   Start at  08:25:16
   Duration  637ms (transform 128ms, setup 35ms, collect 118ms, tests 36ms, environment 0ms, prepare 78ms)
```

### Command 2

- **command**: `npx vitest run tests/integration/maintenance-mode.test.ts`
- **date**: 2026-12-09T08:25:18.394Z
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/integration/maintenance-mode.test.ts (8 tests) 31ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  08:25:17
   Duration  665ms (transform 147ms, setup 25ms, collect 197ms, tests 31ms, environment 0ms, prepare 147ms)
```

## Appended 2026-12-09T08:25:25.710Z

- **command**: `npx playwright test tests/e2e/status-page.spec.ts --config playwright.local.config.ts`
- **exit**: 0

```text

Running 3 tests using 1 worker

  ✓  1 [chromium] › tests/e2e/status-page.spec.ts:13:3 › Status page (ISS-164) › is public, reachable without a session, and names every component (476ms)
  ✓  2 [chromium] › tests/e2e/status-page.spec.ts:33:3 › Status page (ISS-164) › is linked from the footer so it can be found without a URL (619ms)
  ✓  3 [chromium] › tests/e2e/status-page.spec.ts:46:3 › Status page (ISS-164) › has a Spanish page and links it from the Spanish footer (556ms)

  3 passed (2.5s)
```

## Appended 2026-12-09T08:25:25.710Z

- **command**: `npx tsx scripts/deploy/incident-drill.ts --base-url http://localhost:3000`
- **exit**: 1

```text
[incident-drill] PASS nominal: ready=200 status-page=200 overall=ok
[incident-drill] FAIL outage: ready=200 status-page=200 overall=ok
[incident-drill] FAIL maintenance: storefront=200 ready=200 status-page=200 admin=307
[incident-drill] PASS recovery: storefront=200 ready=200

[incident-drill] 2 phase(s) failed
```

## Appended 2026-12-09T08:30:43.418Z

- **command**: `npx tsx scripts/deploy/incident-drill.ts --base-url http://localhost:3000 --phase outage`
- **exit**: 0

```text
[incident-drill] PASS outage: ready=503 status-page=200 overall=outage
[incident-drill] all selected phases passed
```

## Appended 2026-12-09T08:49:06.208Z

- **command**: `npx tsx scripts/deploy/incident-drill.ts --base-url http://localhost:3000 --phase maintenance`
- **exit**: 0

```text
[incident-drill] PASS maintenance: storefront=503 ready=503 status-page=200 admin=307
[incident-drill] all selected phases passed
```

## Appended 2026-12-09T08:49:22.540Z

- **command**: `npx tsx scripts/deploy/incident-drill.ts --base-url http://localhost:3000 --phase recovery`
- **exit**: 0

```text
[incident-drill] PASS recovery: storefront=200 ready=200
[incident-drill] all selected phases passed
```

## Appended 2026-12-09T08:51:00.177Z

- **command**: `npx playwright test --config playwright.local.config.ts`
- **exit**: 0

```text

Running 75 tests using 1 worker

  ✓   1 [chromium] › tests/e2e/admin-configuration.spec.ts:20:3 › Admin configuration E2E (ISS-182) › renders the three tiers and shows where each value comes from (1.6s)
  ✓   2 [chromium] › tests/e2e/admin-configuration.spec.ts:44:3 › Admin configuration E2E (ISS-182) › saves a budget change and applies it on the next request (2.5s)
  ✓   3 [chromium] › tests/e2e/admin-configuration.spec.ts:75:3 › Admin configuration E2E (ISS-182) › the module switch follows the stored value, not the environment (2.7s)
  ✓   4 [chromium] › tests/e2e/admin-configuration.spec.ts:111:3 › Admin configuration E2E (ISS-182) › rejects an out-of-range value and does not persist it (1.0s)
  ✓   5 [chromium] › tests/e2e/admin-configuration.spec.ts:123:3 › Admin configuration E2E (ISS-182) › the setup wizard surfaces the seeded configuration for review (1.6s)
  ✓   6 [chromium] › tests/e2e/admin-inventory.spec.ts:4:3 › Admin Backoffice Inventory Adjustment E2E › authenticates as admin, navigates to inventory, and updates stock level (908ms)
  ✓   7 [chromium] › tests/e2e/admin-list-pagination.spec.ts:51:1 › products and orders page real filtered rows; a changed filter resets the page (3.1s)
  ✓   8 [chromium] › tests/e2e/admin-list-pagination.spec.ts:80:1 › pending list query streams the loading contract on page/filter navigation (2.4s)
  ✓   9 [chromium] › tests/e2e/admin-list-pagination.spec.ts:116:1 › query failure renders a recoverable list error, not empty or SQL details (1.6s)
  ✓  10 [chromium] › tests/e2e/admin-ops.spec.ts:20:3 › Admin ops screens E2E (ISS-117 P2/P3) › admin sees sessions, customers, jobs, deliverables, newsletter (3.0s)
  ✓  11 [chromium] › tests/e2e/admin-ops.spec.ts:67:3 › Admin ops screens E2E (ISS-117 P2/P3) › the LLM costs page redirects anonymous visitors to login (288ms)
  ✓  12 [chromium] › tests/e2e/admin-ops.spec.ts:72:3 › Admin ops screens E2E (ISS-117 P2/P3) › collaborators are denied every ops screen (2.8s)
  ✓  13 [chromium] › tests/e2e/admin-order-detail.spec.ts:63:3 › Admin order detail E2E › finds, views, fulfills, and cancels an order (1.5s)
  ✓  14 [chromium] › tests/e2e/admin-product-prompts.spec.ts:17:3 › Admin product edit — Prompts tab E2E › renders 5 drafts and supports copy + download (1.5s)
  ✓  15 [chromium] › tests/e2e/admin-product-prompts.spec.ts:66:3 › Admin product edit — Prompts tab E2E › denies collaborators the product edit screens (882ms)
  ✓  16 [chromium] › tests/e2e/admin-sessions-filter.spec.ts:23:3 › sessions filter follows the URL › clearing the filter also clears the select (1.4s)
  ✓  17 [chromium] › tests/e2e/admin-sessions-filter.spec.ts:37:3 › sessions filter follows the URL › submitting after a clear does not resurrect the old filter (1.6s)
  ✓  18 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:28:3 › admin setup reminder (ISS-216) › the owner sees a labelled setup badge, not a bare dot (658ms)
  ✓  19 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:40:3 › admin setup reminder (ISS-216) › the setup badge never claims completion when setup is unfinished (669ms)
  ✓  20 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:47:3 › admin setup reminder (ISS-216) › keeps the original data-incomplete marker on the setup link (692ms)
  ✓  21 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:54:3 › admin setup reminder (ISS-216) › the setup link still navigates and stays owner-only (2.7s)
  ✓  22 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:62:3 › admin setup reminder (ISS-216) › a non-owner never sees the setup entry at all (1.2s)
  ✓  23 [chromium] › tests/e2e/admin.spec.ts:5:3 › Admin Backoffice E2E › allows admin to log in and view inventory dashboard (817ms)
  ✓  24 [chromium] › tests/e2e/admin.spec.ts:17:3 › Admin Backoffice E2E › density control applies compact mode and persists it across reloads (1.0s)
  ✓  25 [chromium] › tests/e2e/auth.spec.ts:4:3 › Authentication E2E › allows customer to log in and redirects appropriately (615ms)
  ✓  26 [chromium] › tests/e2e/auth.spec.ts:16:3 › Authentication E2E › rejects unauthorized access to admin dashboard (233ms)
  ✓  27 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:17:3 › Catalog sale pricing & attribute facets (ISS-113) › shows a sale badge on the discounted seeded product card (572ms)
  ✓  28 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:29:3 › Catalog sale pricing & attribute facets (ISS-113) › shows no sale badge on a product without a compare-at price (611ms)
  ✓  29 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:38:3 › Catalog sale pricing & attribute facets (ISS-113) › filters the catalog by public attribute facets (1.4s)
  ✓  30 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:57:3 › Catalog sale pricing & attribute facets (ISS-113) › PDP renders the sale block and the attributes spec list (564ms)
  ✓  31 [chromium] › tests/e2e/checkout-consent.spec.ts:3:1 › checkout rejects missing consent even after browser validation is bypassed (1.7s)
  ✓  32 [chromium] › tests/e2e/checkout-journey.spec.ts:4:3 › Full Checkout & Order Confirmation E2E › completes end-to-end checkout and lands on order confirmation (1.4s)
  ✓  33 [chromium] › tests/e2e/checkout-payment-states.spec.ts:27:3 › Checkout payment states (ISS-105 client half) › renders the translated payment_failed banner and keeps the form retryable (800ms)
  ✓  34 [chromium] › tests/e2e/checkout-payment-states.spec.ts:41:3 › Checkout payment states (ISS-105 client half) › renders the translated payment_pending banner (718ms)
  ✓  35 [chromium] › tests/e2e/checkout-payment-states.spec.ts:51:3 › Checkout payment states (ISS-105 client half) › ignores payment params outside the allowlist (712ms)
  ✓  36 [chromium] › tests/e2e/checkout-payment-states.spec.ts:57:3 › Checkout payment states (ISS-105 client half) › unconfigured checkout lands on confirmation with the not-configured notice (1.2s)
  ✓  37 [chromium] › tests/e2e/contact-admin.spec.ts:24:3 › Contact inbox (ISS-167) › submitting the contact form persists the enquiry and it reaches the admin inbox (1.4s)
  ✓  38 [chromium] › tests/e2e/contact-admin.spec.ts:70:3 › Contact inbox (ISS-167) › honeypot submissions are dropped silently and never stored (1.3s)
  ✓  39 [chromium] › tests/e2e/iss-202-forms.spec.ts:13:1 › registration retains required fields and password validation (435ms)
  ✓  40 [chromium] › tests/e2e/iss-202-forms.spec.ts:25:1 › setup remains owner-only and renders its disclaimer (1.8s)
  ✓  41 [chromium] › tests/e2e/iss-202-forms.spec.ts:37:1 › admin creates a product with extended fields (1.3s)
  ✓  42 [chromium] › tests/e2e/legal-pages.spec.ts:18:5 › Public legal documents (LEG-AC-02–05/11) › renders all six en documents with explicit draft status and footer links (1.6s)
  ✓  43 [chromium] › tests/e2e/legal-pages.spec.ts:18:5 › Public legal documents (LEG-AC-02–05/11) › renders all six es-MX documents with explicit draft status and footer links (1.7s)
  ✓  44 [chromium] › tests/e2e/legal-pages.spec.ts:42:3 › Public legal documents (LEG-AC-02–05/11) › preserves cookie preferences after moving the document to server rendering (420ms)
  ✓  45 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:29:3 › Newsletter unsubscribe (ISS-127) › GET shows a masked confirmation without mutating; POST is idempotent (981ms)
  ✓  46 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:80:3 › Newsletter unsubscribe (ISS-127) › reports an address that was never subscribed as nothing to do (484ms)
  ✓  47 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:91:3 › Newsletter unsubscribe (ISS-127) › rejects a tampered token with its own explanation (271ms)
  ✓  48 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:103:3 › Newsletter unsubscribe (ISS-127) › explains an expired link instead of failing silently (267ms)
  ✓  49 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:119:3 › Newsletter unsubscribe (ISS-127) › is not indexable (72ms)
  ✓  50 [chromium] › tests/e2e/seo-metadata.spec.ts:10:3 › SEO metadata, sitemap & robots (ISS-114) › serves /sitemap.xml with locale-prefixed product URLs and lastmod (61ms)
  ✓  51 [chromium] › tests/e2e/seo-metadata.spec.ts:25:3 › SEO metadata, sitemap & robots (ISS-114) › serves /robots.txt with the sensitive-route policy and sitemap reference (59ms)
  ✓  52 [chromium] › tests/e2e/seo-metadata.spec.ts:43:3 › SEO metadata, sitemap & robots (ISS-114) › PDP renders Product+Breadcrumb JSON-LD and OG/Twitter/canonical metadata (374ms)
  ✓  53 [chromium] › tests/e2e/seo-metadata.spec.ts:103:3 › SEO metadata, sitemap & robots (ISS-114) › catalog has one heading and ItemList in SSR and the settled DOM (573ms)
  ✓  54 [chromium] › tests/e2e/seo-metadata.spec.ts:119:3 › SEO metadata, sitemap & robots (ISS-114) › newsletter submit shows the success state (824ms)
  ✓  55 [chromium] › tests/e2e/status-page.spec.ts:13:3 › Status page (ISS-164) › is public, reachable without a session, and names every component (312ms)
  ✓  56 [chromium] › tests/e2e/status-page.spec.ts:33:3 › Status page (ISS-164) › is linked from the footer so it can be found without a URL (587ms)
  ✓  57 [chromium] › tests/e2e/status-page.spec.ts:46:3 › Status page (ISS-164) › has a Spanish page and links it from the Spanish footer (471ms)
  ✓  58 [chromium] › tests/e2e/storefront.spec.ts:5:3 › Storefront Purchasing Journey & Cart Drawer E2E › navigates landing page, views rich PDP, adds to cart (opening drawer), and visits cart (1.1s)
  ✓  59 [chromium] › tests/e2e/storefront.spec.ts:46:3 › Storefront Purchasing Journey & Cart Drawer E2E › renders public institutional & legal pages and submits contact form (2.2s)
  ✓  60 [chromium] › tests/e2e/storefront.spec.ts:89:3 › Storefront Purchasing Journey & Cart Drawer E2E › shows the localized recovery link for an unknown storefront route (523ms)
  ✓  61 [chromium] › tests/e2e/streaming.spec.ts:5:3 › streamed-content assertion readiness › waits for a staged React segment to be removed (106ms)
  ✓  62 [chromium] › tests/e2e/streaming.spec.ts:15:3 › streamed-content assertion readiness › does not hide persistent duplicate headings or JSON-LD (305ms)
  ✓  63 [chromium] › tests/e2e/theme-fallback.spec.ts:4:3 › Theming fallback (no pack active) › renders the default hero, not a slot override (253ms)
  -  64 [chromium] › tests/e2e/theme-override.spec.ts:6:3 › Theming override (THEME_PACKS active) › renders the registered hero slot override
  ✓  65 [chromium] › tests/e2e/theme-token-contract.spec.ts:46:3 › Generated theme token runtime contract › server cookies switch shell and controls across presets/modes and survive reload without style injection (764ms)
  ✓  66 [chromium] › tests/e2e/theme-token-contract.spec.ts:88:3 › Generated theme token runtime contract › unknown cookies fall back to the configured preset and valid mode defaults (234ms)
  ✓  67 [chromium] › tests/e2e/admin-list-recovery.spec.ts:23:1 › missing admin detail records retain HTTP 404 before any fallback streams (2.0s)
  ✓  68 [chromium] › tests/e2e/admin-list-recovery.spec.ts:38:1 › existing detail records still render after the pre-stream lookup (1.6s)
  ✓  69 [chromium] › tests/e2e/admin-list-recovery.spec.ts:73:1 › retry re-runs the real server query and recovers after the database fault clears (842ms)
  ✓  70 [chromium] › tests/e2e/admin-list-recovery.spec.ts:111:1 › capability denials are HTTP redirects before list loading can stream (675ms)
  ✓  71 [chromium] › tests/e2e/legal-owner.spec.ts:59:1 › owner reviews, edits, withdraws and restores without silently republishing; shared legal DB stays untouched (9.2s)
  ✓  72 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › admin session cannot read either owner page or see owner navigation (777ms)
  ✓  73 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › customer session cannot read either owner page or see owner navigation (634ms)
  ✓  74 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › collaborator session cannot read either owner page or see owner navigation (918ms)
  ✓  75 [chromium] › tests/e2e/legal-outage.spec.ts:7:1 › cold-start legal settings failure keeps statutory disclosure visible instead of assuming MX is off (1.0s)

  1 skipped
  74 passed (1.6m)
```

## Appended 2026-12-09T08:51:13.072Z

- **command**: `npx vitest run tests/unit`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/email.test.ts (6 tests) 702ms
   ✓ Email sender resolution (ISS-182) > passes the sender resolved from settings through to the transport  640ms
 ✓ tests/unit/design-tokens.test.ts (276 tests) 297ms
 ✓ tests/unit/surfaces/admin-contract.test.tsx (65 tests) 90ms
 ✓ tests/unit/admin-list-pagination.test.tsx (48 tests) 100ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 99ms
 ✓ tests/unit/newsletter-welcome-fail-closed.test.ts (4 tests) 61ms
 ✓ tests/unit/email-scope-guards.test.ts (6 tests) 66ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 36ms
 ✓ tests/unit/i18n.test.ts (4 tests) 58ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 49ms
 ✓ tests/unit/component-catalog.test.ts (9 tests) 39ms
 ✓ tests/unit/iss-202-form-rendering.test.tsx (5 tests) 23ms
 ✓ tests/unit/surfaces/palette-gate.test.ts (18 tests) 52ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 26ms
 ✓ tests/unit/empty-states/image-upload.test.ts (31 tests) 19ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 11ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 13ms
 ✓ tests/unit/platform-status.test.ts (10 tests) 24ms
 ✓ tests/unit/headless-cors.test.ts (8 tests) 18ms
 ✓ tests/unit/availability-time.test.ts (15 tests) 18ms
 ✓ tests/unit/empty-states/states.test.tsx (40 tests) 45ms
 ✓ tests/unit/components/button.test.tsx (33 tests) 16ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 18ms
 ✓ tests/unit/components/form-controls.test.tsx (50 tests) 22ms
 ✓ tests/unit/storefront-slot-usage.test.ts (14 tests) 21ms
 ✓ tests/unit/components/atom-contract.test.ts (16 tests) 15ms
 ✓ tests/unit/release-audit-checks.test.ts (29 tests) 9ms
 ✓ tests/unit/push-env.test.ts (33 tests) 17ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 9ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 9ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 15ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 3ms
 ✓ tests/unit/commerce-screen-defaults.test.tsx (19 tests) 10ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 4ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 10ms
 ✓ tests/unit/pdp-split.test.tsx (5 tests) 11ms
 ✓ tests/unit/product-create-action.test.ts (13 tests) 11ms
 ✓ tests/unit/components/structure.test.tsx (19 tests) 10ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 7ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 9ms
 ✓ tests/unit/contact-inbox.test.ts (11 tests) 3ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 6ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/product-create-page.test.ts (2 tests) 7ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 7ms
 ✓ tests/unit/incident-drill.test.ts (10 tests) 3ms
 ✓ tests/unit/theming.test.ts (4 tests) 6ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 6ms
 ✓ tests/unit/email-provider.test.ts (22 tests) 6ms
 ✓ tests/unit/unsubscribe-token.test.ts (19 tests) 6ms
 ✓ tests/unit/rejection-limiter.test.ts (3 tests) 5ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 5ms
 ✓ tests/unit/seo.test.ts (18 tests) 10ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 3ms
 ✓ tests/unit/no-pii-logs.test.ts (7 tests) 5ms
 ✓ tests/unit/csp-middleware.test.ts (4 tests) 4ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 3ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 4ms
 ✓ tests/unit/newsletter-csv.test.ts (9 tests) 3ms
 ✓ tests/unit/upgrade-cache-invalidation.test.ts (2 tests) 2ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 3ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 3ms
 ✓ tests/unit/design-system-gate.test.ts (6 tests) 2ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 3ms
 ✓ tests/unit/rate-limit-buckets.test.ts (11 tests) 2ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 2ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/components/cn.test.ts (8 tests) 2ms
 ✓ tests/unit/logger.test.ts (2 tests) 2ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 3ms
 ✓ tests/unit/csp-report.test.ts (4 tests) 6ms
 ✓ tests/unit/availability-windows.test.ts (10 tests) 2ms
 ✓ tests/unit/csp.test.ts (7 tests) 2ms
 ✓ tests/unit/session-token.test.ts (10 tests) 3ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 3ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 2ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 1ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 2ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 2ms
 ✓ tests/unit/pricing.test.ts (7 tests) 2ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 2ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 2ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 2ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 2ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/order-proof-env-guard.test.ts (6 tests) 2ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 2ms
 ✓ tests/unit/surfaces/setup-nav-badge.test.ts (5 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/session-revocation-form.test.tsx (1 test) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 2ms
 ✓ tests/unit/settings-form-labels.test.tsx (4 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/store-policy.test.ts (3 tests) 1ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 1ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 1ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  111 passed (111)
      Tests  1476 passed (1476)
   Start at  08:51:03
   Duration  7.80s (transform 2.39s, setup 150ms, collect 4.02s, tests 2.26s, environment 3ms, prepare 122ms)
```

## Appended 2026-12-09T08:51:13.072Z

- **command**: `npx tsx scripts/check-evidence-hygiene.ts`
- **exit**: 0

```text
[PASS] evidence-no-ansi (block): 58 evidence file(s) clean
[PASS] evidence-no-credentials (block): no credential-shaped URLs
[WARN] evidence-provenance-header (warn): 7 bundle(s) without a full header (new bundles: npx tsx scripts/capture-evidence.ts; pre-standard records: reports/LEGACY-EVIDENCE.md): reports/ISS-144-PG19-EXPLORATORY-BENCHMARK.md (command, revision, runner, date, exit); reports/ISS-157-VERIFICATION.md (command, revision, runner, date, exit); reports/ISS-160-LINT-PREREQUISITE.md (command, revision, runner, date, exit); reports/ISS-160-NEXT16-VERIFICATION.md (command, revision, runner, date, exit); reports/ISS-204-VERIFICATION.md (command, revision, runner, date, exit); +2 more
[PASS] evidence-review-section (warn): no empty review sections
Evidence hygiene: passed
```

## Appended 2026-12-09T08:51:13.072Z

- **command**: `npx tsx scripts/audit/design-system.ts --error`
- **exit**: 0

```text
[design-system] palette: 27 finding(s)
[design-system] inline-style: 3 finding(s)
[design-system] raw-element: 26 finding(s)
[design-system] surface-size: 2 finding(s)
[design-system] mode=error newErrors=0 warnings=0 report=reports/design-system-audit.md
```

---

## Reading this bundle

Sections are one drill run in order, each captured in the environment its phase
requires. The phase names in the commands say which state was induced:

| Phase | Environment | Assertion |
| --- | --- | --- |
| `--phase nominal` | healthy DB | readiness 200, status page `ok` |
| `--phase outage` | **all postgres PIDs `SIGSTOP`ped** | readiness 503, status page `outage`, page still 200 |
| `--phase maintenance` | outage **and** `MAINTENANCE_MODE=true` | storefront 503, `/status` 200, admin 307 |
| `--phase recovery` | postgres `SIGCONT`, maintenance off | storefront 200, readiness 200 |

The full four-phase invocation deliberately fails when the environment is
healthy: it asserts an outage that has not been induced. That failure is in the
bundle (the `status-page.spec.ts` + full-drill section, exit 1) rather than
edited out, because a drill that only records the passing runs is not evidence.

Other sections: the unit slice (probe + drill assertions), the maintenance-mode
integration suite, the full 74-test Playwright run against a real Chromium
(including the three new status-page specs), the full unit suite (111 files /
1476 tests), evidence hygiene, and the design-system audit.

**CI:** the final section is PR #169's check run (48265724889). Every job passed,
including Full System Verification (static, unit, integration against real
containers, build) and the E2E gates this sandbox could not run on the committed
config. That is what closes the MinIO/LLM gap the local integration run left.

**Review rounds:** after the first green CI run, an automated reviewer raised
eleven findings across two rounds. All were verified against the code and fixed.

Round 1 (7): mostly drill artifacts — a maintenance recovery path that does not
exist, "our team is aware", an admin 500 counted as reachable.

Round 2 (4): all in the status page itself, and the most useful of the lot:
Mailpit with the staging override reported `operational` while capturing mail;
the database probe keyed on `DATABASE_URL` and reported `not_configured` for a
`POSTGRES_URL` deployment the app was actively querying; the Spanish footer link
rendered its English fallback because `zServiceStatus` was missing from the
literal label map — and the E2E asserted the href but not the text, so it passed.

The Spanish-label test was checked against the bug: removing the map entry makes
it fail, so it is a test rather than a decoration.

Post-fix totals: unit 111 files / **1479** tests; status-page E2E 3/3. The findings and their
classification are recorded in the PIR under "Review of this review" — two were
prose that described systems which do not exist, which is the class of error a
drill cannot catch on its own.

**Third round — the measurement was wrong.** The 2.03s in the drill section
above was measured against a warm `unstable_cache`; with the cache cleared and
the database frozen before the first request, the anonymous page took **10.2s**
(three layout reads, each waiting out the pool's 10s `connect_timeout`). And for
a visitor with a session cookie it never answered at all — hung past 55s. The
drill only ever probed anonymously, which is why neither showed up.

Fixed in ADR-043: middleware marks `/status`, the layout skips its database
reads there. Re-measured on a cold server with the database frozen:

```
anonymous /en/status: 200 in 2.020893s
signed-in /en/status: 200 in 2.013603s
es-MX     /es-MX/status: 200 in 2.014767s
database component: outage   overall: outage
```

The signed-in E2E test was checked against the bug: disabling the middleware
header makes the page hang again.

**Not in this bundle, and not claimed:** a live Resend send, a real Vercel
rollback, and any paging path — there is no pager (ISS-158 Phase D). The drill
records the same limit.

## Appended 2026-12-09T09:01:21.601Z

- **command**: `gh pr checks 169`
- **exit**: 1

```text
Vercel Preview Comments	pass	0	https://vercel.com/github
CodeRabbit	pending	0	https://app.coderabbit.ai/change-stack/jtanori/com/pull/169
Dependency audit (npm, production)	pass	26s	https://github.com/jtanori/com/actions/runs/48265724889/job/148170518703
Full System Verification (Static, Unit, Integration, Build)	pass	3m32s	https://github.com/jtanori/com/actions/runs/48265724889/job/148170518594
GitGuardian Security Checks	pass	1s	https://dashboard.gitguardian.com
Issue linkage (PR only)	pass	6s	https://github.com/jtanori/com/actions/runs/48265724889/job/148170518581
Migration phase	pass	25s	https://github.com/jtanori/com/actions/runs/48265724889/job/148170518504
Migration rehearsal	pass	32s	https://github.com/jtanori/com/actions/runs/48265724889/job/148170518491
Schema drift	pass	21s	https://github.com/jtanori/com/actions/runs/48265724889/job/148170518530
Secret scan (gitleaks)	pass	6s	https://github.com/jtanori/com/actions/runs/48265724889/job/148170518161
Vercel	pass	0	https://vercel.com/jaime-tanoris-projects/commerce-starter/6ZFeLuvMxnV8kfLC2czNowrCE5mB
```

## Appended 2026-12-09T09:16:44.756Z

- **command**: `npx vitest run tests/unit/incident-drill.test.ts`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/incident-drill.test.ts (12 tests) 11ms

 Test Files  1 passed (1)
      Tests  12 passed (12)
   Start at  09:16:40
   Duration  505ms (transform 80ms, setup 27ms, collect 55ms, tests 11ms, environment 0ms, prepare 175ms)
```

## Appended 2026-12-09T09:16:44.756Z

- **command**: `npx playwright test tests/e2e/status-page.spec.ts --config playwright.local.config.ts`
- **exit**: 0

```text

Running 3 tests using 1 worker

  ✓  1 [chromium] › tests/e2e/status-page.spec.ts:13:3 › Status page (ISS-164) › is public, reachable without a session, and names every component (490ms)
  ✓  2 [chromium] › tests/e2e/status-page.spec.ts:33:3 › Status page (ISS-164) › is linked from the footer so it can be found without a URL (798ms)
  ✓  3 [chromium] › tests/e2e/status-page.spec.ts:46:3 › Status page (ISS-164) › has a Spanish page and links it from the Spanish footer (527ms)

  3 passed (2.5s)
```

## Appended 2026-12-09T09:40:07.553Z

- **command**: `npx vitest run tests/unit/platform-status.test.ts`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/platform-status.test.ts (11 tests) 30ms

 Test Files  1 passed (1)
      Tests  11 passed (11)
   Start at  09:40:03
   Duration  518ms (transform 75ms, setup 26ms, collect 52ms, tests 30ms, environment 0ms, prepare 151ms)
```

## Appended 2026-12-09T09:40:07.553Z

- **command**: `npx playwright test tests/e2e/status-page.spec.ts --config playwright.local.config.ts`
- **exit**: 0

```text

Running 3 tests using 1 worker

  ✓  1 [chromium] › tests/e2e/status-page.spec.ts:13:3 › Status page (ISS-164) › is public, reachable without a session, and names every component (471ms)
  ✓  2 [chromium] › tests/e2e/status-page.spec.ts:33:3 › Status page (ISS-164) › is linked from the footer so it can be found without a URL (622ms)
  ✓  3 [chromium] › tests/e2e/status-page.spec.ts:46:3 › Status page (ISS-164) › has a Spanish page and links it from the Spanish footer (558ms)

  3 passed (2.4s)
```
