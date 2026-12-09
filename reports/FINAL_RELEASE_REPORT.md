# Milestone Release & Verification Report

~~~
Platform: Next.js 16 App Router (React 19) + PostgreSQL 16 + Drizzle ORM
Status: see gate results below
~~~

## Verification Summary Table

| Gate | Verification Level | Command | Result |
|---|---|---|---|
| 1. Static Typing | Static | 
> commerce-starter@0.1.0 typecheck
> tsc --noEmit | PASS (0 errors) |
| 2. Code Quality | Static | 
> commerce-starter@0.1.0 lint
> bash scripts/lint.sh | PASS (0 warnings, 0 errors) |
| 2b. Component Catalog | Static | 
> commerce-starter@0.1.0 catalog:check
> tsx scripts/generate-component-catalog.ts --check

[catalog] OK | PASS |
| 2c. Design System | Static | 
> commerce-starter@0.1.0 audit:design-system
> tsx scripts/audit/design-system.ts --error

[design-system] palette: 27 finding(s)
[design-system] inline-style: 3 finding(s)
[design-system] raw-element: 26 finding(s)
[design-system] surface-size: 2 finding(s)
[design-system] mode=error newErrors=0 warnings=0 report=reports/design-system-audit.md + 
> commerce-starter@0.1.0 theme:check
> tsx scripts/generate-theme-css.ts --check

Theme CSS is current (75439 bytes; 8106 bytes gzip). | PASS |
| 3. Unit Tests | Unit | 
> commerce-starter@0.1.0 test:unit
> vitest run tests/unit


 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/design-tokens.test.ts (276 tests) 278ms
 ✓ tests/unit/email.test.ts (6 tests) 553ms
   ✓ Email sender resolution (ISS-182) > passes the sender resolved from settings through to the transport  497ms
 ✓ tests/unit/admin-list-pagination.test.tsx (48 tests) 102ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 86ms
 ✓ tests/unit/surfaces/admin-contract.test.tsx (65 tests) 78ms
 ✓ tests/unit/email-scope-guards.test.ts (6 tests) 54ms
 ✓ tests/unit/i18n.test.ts (4 tests) 42ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 37ms
 ✓ tests/unit/component-catalog.test.ts (9 tests) 56ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 36ms
 ✓ tests/unit/surfaces/palette-gate.test.ts (18 tests) 28ms
 ✓ tests/unit/components/form-controls.test.tsx (50 tests) 19ms
 ✓ tests/unit/empty-states/states.test.tsx (40 tests) 22ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 11ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 21ms
 ✓ tests/unit/storefront-slot-usage.test.ts (14 tests) 18ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 22ms
 ✓ tests/unit/availability-time.test.ts (15 tests) 18ms
 ✓ tests/unit/headless-cors.test.ts (8 tests) 18ms
 ✓ tests/unit/iss-202-form-rendering.test.tsx (5 tests) 18ms
 ✓ tests/unit/components/button.test.tsx (33 tests) 17ms
 ✓ tests/unit/components/atom-contract.test.ts (16 tests) 14ms
 ✓ tests/unit/empty-states/image-upload.test.ts (31 tests) 14ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 10ms
 ✓ tests/unit/product-create-page.test.ts (2 tests) 6ms
 ✓ tests/unit/push-env.test.ts (33 tests) 11ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 9ms
 ✓ tests/unit/components/structure.test.tsx (19 tests) 13ms
 ✓ tests/unit/pdp-split.test.tsx (5 tests) 9ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 9ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 9ms
 ✓ tests/unit/product-create-action.test.ts (13 tests) 9ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 8ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 9ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 4ms
 ✓ tests/unit/release-audit-checks.test.ts (29 tests) 8ms
 ✓ tests/unit/commerce-screen-defaults.test.tsx (19 tests) 8ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 8ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 6ms
 ✓ tests/unit/session-token.test.ts (10 tests) 3ms
 ✓ tests/unit/theming.test.ts (4 tests) 6ms
 ✓ tests/unit/rate-limit-buckets.test.ts (10 tests) 2ms
 ✓ tests/unit/unsubscribe-token.test.ts (19 tests) 5ms
 ✓ tests/unit/email-provider.test.ts (22 tests) 6ms
 ✓ tests/unit/seo.test.ts (18 tests) 5ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 5ms
 ✓ tests/unit/rejection-limiter.test.ts (3 tests) 4ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 6ms
 ✓ tests/unit/newsletter-csv.test.ts (9 tests) 3ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 5ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 3ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 3ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/contact-inbox.test.ts (11 tests) 2ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 3ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 3ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 3ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 3ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 2ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 2ms
 ✓ tests/unit/design-system-gate.test.ts (6 tests) 2ms
 ✓ tests/unit/components/cn.test.ts (8 tests) 4ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/logger.test.ts (2 tests) 2ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 2ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 2ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/pricing.test.ts (7 tests) 4ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/availability-windows.test.ts (10 tests) 2ms
 ✓ tests/unit/upgrade-cache-invalidation.test.ts (2 tests) 2ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 1ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 2ms
 ✓ tests/unit/order-proof-env-guard.test.ts (6 tests) 2ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 1ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/session-revocation-form.test.tsx (1 test) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/surfaces/setup-nav-badge.test.ts (5 tests) 1ms
 ✓ tests/unit/settings-form-labels.test.tsx (4 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/store-policy.test.ts (3 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 1ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 0ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  104 passed (104)
      Tests  1429 passed (1429)
   Start at  06:30:52
   Duration  6.22s (transform 1.87s, setup 121ms, collect 3.18s, tests 1.84s, environment 3ms, prepare 98ms) | PASS |
| 4. Integration Tests | Integration | 
> commerce-starter@0.1.0 test:integration
> vitest run tests/integration


 RUN  v3.2.7 /home/user/com

 ✓ tests/integration/legal-release.test.ts (7 tests) 8187ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > exits zero for demo drafts and one for the same live fixture, with a report  856ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > blocks missing MX fields, placeholders and unreviewed publications, then passes complete reviewed live data  995ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > returns BLOCK for unreachable DB or missing settings instead of inventing demo mode  846ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > release-audit writes the legal BLOCK section and exits nonzero; existing gates still execute  5354ms
 ✓ tests/integration/legal-bootstrap.test.ts (3 tests) 2701ms
   ✓ ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008  895ms
   ✓ ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS  1542ms
 ✓ tests/integration/release-audit.test.ts (4 tests) 1361ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > security-smoke exits 1 on a seeded secret log and 0 on a clean tree  405ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > migration-safety fixture exits 1 without an allow-destructive comment and 0 with it  327ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > verification-debt exits 1 with an open row and 0 when empty  341ms
 ✓ tests/integration/headless-api.test.ts (12 tests) 1144ms
 ✓ tests/integration/checkout-consent.test.ts (17 tests) 834ms
   ✓ ISS-126 real-session server action/page boundaries > rejects admin on owner pages and actions, including forged actor fields  300ms
 ✓ tests/integration/admin-list-pagination.test.tsx (17 tests) 672ms
 ✓ tests/integration/auth-mfa.test.ts (5 tests) 450ms
 ✓ tests/integration/seeded-users.test.ts (5 tests) 351ms
 ✓ tests/integration/legal-documents.test.ts (8 tests) 378ms
stdout | tests/integration/booking-email.test.ts
[db:migrate] connecting to database...

stdout | tests/integration/booking-email.test.ts
[db:migrate] advisory lock acquired
[db:migrate] applying pending drizzle migrations...

stdout | tests/integration/booking-email.test.ts
[db:migrate] migrations applied successfully

stdout | tests/integration/booking-email.test.ts
[db:seed] connecting to database...
[db:seed] seeding initial users...

stdout | tests/integration/booking-email.test.ts
[db:seed] seeding categories...

stdout | tests/integration/booking-email.test.ts
[db:seed] seeding products & variants...

stdout | tests/integration/booking-email.test.ts
[db:seed] seeding inventory levels...

stdout | tests/integration/booking-email.test.ts
[db:seed] database seeded successfully

 ✓ tests/integration/booking-email.test.ts (6 tests) 317ms
 ✓ tests/integration/session-revocation-race.test.ts (7 tests) 291ms
 ✓ tests/integration/session-revocation.test.ts (9 tests) 256ms
 ✓ tests/integration/auth.test.ts (5 tests) 230ms
 ✓ tests/integration/auth-session.test.ts (3 tests) 178ms
stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:migrate] connecting to database...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:migrate] advisory lock acquired
[db:migrate] applying pending drizzle migrations...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:migrate] migrations applied successfully

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] connecting to database...
[db:seed] seeding initial users...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] seeding categories...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] seeding products & variants...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] seeding inventory levels...

stdout | tests/integration/catalog.test.ts > Integration: Catalog Module
[db:seed] database seeded successfully

 ✓ tests/integration/catalog.test.ts (5 tests) 175ms
 ✓ tests/integration/legal-admin.test.ts (9 tests) 161ms
 ✓ tests/integration/ai-deliverables-cost-controls.test.ts (6 tests) 141ms
 ✓ tests/integration/contact-inbox.test.ts (7 tests) 97ms
 ✓ tests/integration/newsletter-lifecycle.test.ts (15 tests) 116ms
 ✓ tests/integration/admin-actions.test.ts (22 tests) 88ms
 ✓ tests/integration/worker-route.test.ts (1 test) 84ms
 ✓ tests/integration/cart.test.ts (2 tests) 81ms
 ✓ tests/integration/payments-checkout.test.ts (2 tests) 66ms
 ✓ tests/integration/newsletter.test.ts (8 tests) 63ms
 ✓ tests/integration/product-customizations.test.ts (5 tests) 67ms
 ✓ tests/integration/session-signing.test.ts (6 tests) 70ms
 ✓ tests/integration/admin-rbac.test.ts (1 test) 50ms
 ✓ tests/integration/owner-governance.test.ts (6 tests) 45ms
 ✓ tests/integration/settings-configuration.test.ts (15 tests) 54ms
 ✓ tests/integration/payments.test.ts (2 tests) 56ms
 ✓ tests/integration/conekta-webhook-secret.test.ts (2 tests) 52ms
 ✓ tests/integration/webhooks.test.ts (2 tests) 53ms
 ✓ tests/integration/ai-deliverables.test.ts (1 test) 49ms
 ✓ tests/integration/dashboard-sprint0.test.ts (8 tests) 48ms
 ✓ tests/integration/deliverables.test.ts (1 test) 55ms
 ✓ tests/integration/storage.test.ts (1 test) 33ms
 ✓ tests/integration/booking-engine.test.ts (1 test) 70ms
 ✓ tests/integration/product-image-contract.test.ts (3 tests) 30ms
 ✓ tests/integration/collaborators.test.ts (2 tests) 22ms
 ✓ tests/integration/contact-rate-limit.test.ts (9 tests) 29ms
 ✓ tests/integration/checkout.test.ts (1 test) 30ms
 ✓ tests/integration/email.test.ts (1 test) 23ms
 ✓ tests/integration/owner-bootstrap.test.ts (5 tests) 20ms
 ✓ tests/integration/inventory.test.ts (3 tests) 22ms
 ✓ tests/integration/surfaces/storefront-contract.test.tsx (34 tests) 16ms
 ✓ tests/integration/booking-reminders.test.ts (1 test) 18ms
 ✓ tests/integration/jobs.test.ts (2 tests) 15ms
 ✓ tests/integration/post-payment-jobs.test.ts (1 test) 8ms
 ✓ tests/integration/checkout-identity.test.ts (3 tests) 10ms
 ✓ tests/integration/maintenance-mode.test.ts (7 tests) 9ms
 ✓ tests/integration/booking-expiry.test.ts (1 test) 7ms
 ✓ tests/integration/db.test.ts (4 tests) 5ms
 ✓ tests/integration/admin-product.test.ts (1 test) 4ms

 Test Files  53 passed (53)
      Tests  314 passed (314)
   Start at  06:31:22
   Duration  23.29s (transform 1.77s, setup 84ms, collect 3.11s, tests 19.39s, environment 2ms, prepare 86ms) | PASS |
| 5. Next.js App Router Build | Operational | 
> commerce-starter@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 48ms

  Creating an optimized production build ...
✓ Compiled successfully in 252ms
  Running TypeScript ...
  Finished TypeScript in 4.1s ...
  Collecting page data using 1 worker ...
  Generating static pages using 1 worker (0/22) ...
  Generating static pages using 1 worker (5/22) 
  Generating static pages using 1 worker (10/22) 
  Generating static pages using 1 worker (16/22) 
✓ Generating static pages using 1 worker (22/22) in 135ms
  Finalizing page optimization ...

Route (app)
┌ ○ /_not-found
├ ƒ /[locale]
├ ƒ /[locale]/about
├ ƒ /[locale]/accessibility
├ ƒ /[locale]/account
├ ƒ /[locale]/admin
├ ƒ /[locale]/admin/bookings
├ ƒ /[locale]/admin/compliance
├ ƒ /[locale]/admin/contact
├ ƒ /[locale]/admin/customers
├ ƒ /[locale]/admin/customers/[id]
├ ƒ /[locale]/admin/deliverables
├ ƒ /[locale]/admin/inventory
├ ƒ /[locale]/admin/jobs
├ ƒ /[locale]/admin/llm-costs
├ ƒ /[locale]/admin/my-calendar
├ ƒ /[locale]/admin/my-orders
├ ƒ /[locale]/admin/my-profile
├ ƒ /[locale]/admin/my-sessions
├ ƒ /[locale]/admin/newsletter
├ ƒ /[locale]/admin/newsletter/export
├ ƒ /[locale]/admin/orders
├ ƒ /[locale]/admin/orders/[orderNumber]
├ ƒ /[locale]/admin/products
├ ƒ /[locale]/admin/products/[id]/edit
├ ƒ /[locale]/admin/products/new
├ ƒ /[locale]/admin/sessions
├ ƒ /[locale]/admin/settings/configuration
├ ƒ /[locale]/admin/settings/legal
├ ƒ /[locale]/admin/setup
├ ƒ /[locale]/admin/users
├ ƒ /[locale]/cart
├ ƒ /[locale]/catalog
├ ƒ /[locale]/checkout
├ ƒ /[locale]/contact
├ ƒ /[locale]/cookies
├ ƒ /[locale]/faq
├ ƒ /[locale]/login
├ ƒ /[locale]/orders/[orderNumber]
├ ƒ /[locale]/owner-setup
├ ƒ /[locale]/privacy
├ ƒ /[locale]/products/[slug]
├ ƒ /[locale]/refunds
├ ƒ /[locale]/register
├ ƒ /[locale]/shipping
├ ƒ /[locale]/terms
├ ƒ /[locale]/unsubscribe
├ ƒ /api/health
├ ƒ /api/jobs/process
├ ƒ /api/ready
├ ƒ /api/v1/account/bookings
├ ƒ /api/v1/account/bookings/[bookingNumber]/cancel
├ ƒ /api/v1/account/bookings/[bookingNumber]/reschedule
├ ƒ /api/v1/account/deliverables/[id]/download
├ ƒ /api/v1/account/orders
├ ƒ /api/v1/account/orders/[orderNumber]
├ ƒ /api/v1/admin/inventory/[variantId]/adjust
├ ƒ /api/v1/admin/orders
├ ƒ /api/v1/admin/orders/[orderNumber]
├ ƒ /api/v1/admin/orders/[orderNumber]/cancel
├ ƒ /api/v1/admin/orders/[orderNumber]/fulfill
├ ƒ /api/v1/admin/products
├ ƒ /api/v1/admin/products/[id]
├ ƒ /api/v1/admin/products/[id]/images
├ ƒ /api/v1/admin/products/[id]/images/[imageId]
├ ƒ /api/v1/admin/products/[id]/prompts
├ ƒ /api/v1/admin/sessions
├ ƒ /api/v1/admin/sessions/[bookingNumber]
├ ƒ /api/v1/admin/sessions/[bookingNumber]/reassign
├ ƒ /api/v1/auth/login
├ ƒ /api/v1/auth/logout
├ ƒ /api/v1/auth/me
├ ƒ /api/v1/auth/register
├ ƒ /api/v1/booking/reserve
├ ƒ /api/v1/booking/slots
├ ƒ /api/v1/cart
├ ƒ /api/v1/catalog/products
├ ƒ /api/v1/catalog/products/[slug]
├ ƒ /api/v1/checkout
├ ƒ /api/v1/contact
├ ƒ /api/v1/newsletter
├ ƒ /api/v1/newsletter/unsubscribe
├ ƒ /api/v1/products/[id]/images/[imageId]
├ ƒ /api/webhooks/conekta
├ ƒ /api/webhooks/stripe
├ ○ /robots.txt
├ ƒ /sitemap.xml
├ ƒ /spec
└ ƒ /spec/agent


ƒ Proxy (Middleware)

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand | PASS |
| 6. End-to-End Browser Journeys | E2E | 
> commerce-starter@0.1.0 test:e2e
> playwright test


Running 72 tests using 1 worker

  ✓   1 [chromium] › tests/e2e/admin-configuration.spec.ts:20:3 › Admin configuration E2E (ISS-182) › renders the three tiers and shows where each value comes from (1.7s)
  ✓   2 [chromium] › tests/e2e/admin-configuration.spec.ts:44:3 › Admin configuration E2E (ISS-182) › saves a budget change and applies it on the next request (2.2s)
  ✓   3 [chromium] › tests/e2e/admin-configuration.spec.ts:75:3 › Admin configuration E2E (ISS-182) › the module switch follows the stored value, not the environment (2.1s)
  ✓   4 [chromium] › tests/e2e/admin-configuration.spec.ts:111:3 › Admin configuration E2E (ISS-182) › rejects an out-of-range value and does not persist it (1.1s)
  ✓   5 [chromium] › tests/e2e/admin-configuration.spec.ts:123:3 › Admin configuration E2E (ISS-182) › the setup wizard surfaces the seeded configuration for review (1.2s)
  ✓   6 [chromium] › tests/e2e/admin-inventory.spec.ts:4:3 › Admin Backoffice Inventory Adjustment E2E › authenticates as admin, navigates to inventory, and updates stock level (894ms)
  ✘   7 [chromium] › tests/e2e/admin-list-pagination.spec.ts:51:1 › products and orders page real filtered rows; a changed filter resets the page (2.5s)
  ✓   8 [chromium] › tests/e2e/admin-list-pagination.spec.ts:51:1 › products and orders page real filtered rows; a changed filter resets the page (retry #1) (3.9s)
  ✓   9 [chromium] › tests/e2e/admin-list-pagination.spec.ts:80:1 › pending list query streams the loading contract on page/filter navigation (2.1s)
  ✓  10 [chromium] › tests/e2e/admin-list-pagination.spec.ts:116:1 › query failure renders a recoverable list error, not empty or SQL details (1.4s)
  ✓  11 [chromium] › tests/e2e/admin-ops.spec.ts:20:3 › Admin ops screens E2E (ISS-117 P2/P3) › admin sees sessions, customers, jobs, deliverables, newsletter (2.5s)
  ✓  12 [chromium] › tests/e2e/admin-ops.spec.ts:67:3 › Admin ops screens E2E (ISS-117 P2/P3) › the LLM costs page redirects anonymous visitors to login (344ms)
  ✓  13 [chromium] › tests/e2e/admin-ops.spec.ts:72:3 › Admin ops screens E2E (ISS-117 P2/P3) › collaborators are denied every ops screen (2.2s)
  ✓  14 [chromium] › tests/e2e/admin-order-detail.spec.ts:63:3 › Admin order detail E2E › finds, views, fulfills, and cancels an order (1.2s)
  ✓  15 [chromium] › tests/e2e/admin-product-prompts.spec.ts:17:3 › Admin product edit — Prompts tab E2E › renders 5 drafts and supports copy + download (1.4s)
  ✓  16 [chromium] › tests/e2e/admin-product-prompts.spec.ts:66:3 › Admin product edit — Prompts tab E2E › denies collaborators the product edit screens (846ms)
  ✓  17 [chromium] › tests/e2e/admin-sessions-filter.spec.ts:23:3 › sessions filter follows the URL › clearing the filter also clears the select (1.2s)
  ✓  18 [chromium] › tests/e2e/admin-sessions-filter.spec.ts:37:3 › sessions filter follows the URL › submitting after a clear does not resurrect the old filter (1.5s)
  ✓  19 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:28:3 › admin setup reminder (ISS-216) › the owner sees a labelled setup badge, not a bare dot (715ms)
  ✓  20 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:40:3 › admin setup reminder (ISS-216) › the setup badge never claims completion when setup is unfinished (638ms)
  ✓  21 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:47:3 › admin setup reminder (ISS-216) › keeps the original data-incomplete marker on the setup link (644ms)
  ✓  22 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:54:3 › admin setup reminder (ISS-216) › the setup link still navigates and stays owner-only (2.6s)
  ✓  23 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:62:3 › admin setup reminder (ISS-216) › a non-owner never sees the setup entry at all (1.0s)
  ✓  24 [chromium] › tests/e2e/admin.spec.ts:5:3 › Admin Backoffice E2E › allows admin to log in and view inventory dashboard (671ms)
  ✓  25 [chromium] › tests/e2e/admin.spec.ts:17:3 › Admin Backoffice E2E › density control applies compact mode and persists it across reloads (902ms)
  ✓  26 [chromium] › tests/e2e/auth.spec.ts:4:3 › Authentication E2E › allows customer to log in and redirects appropriately (595ms)
  ✓  27 [chromium] › tests/e2e/auth.spec.ts:16:3 › Authentication E2E › rejects unauthorized access to admin dashboard (319ms)
  ✓  28 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:17:3 › Catalog sale pricing & attribute facets (ISS-113) › shows a sale badge on the discounted seeded product card (772ms)
  ✓  29 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:29:3 › Catalog sale pricing & attribute facets (ISS-113) › shows no sale badge on a product without a compare-at price (976ms)
  ✓  30 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:38:3 › Catalog sale pricing & attribute facets (ISS-113) › filters the catalog by public attribute facets (1.5s)
  ✓  31 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:57:3 › Catalog sale pricing & attribute facets (ISS-113) › PDP renders the sale block and the attributes spec list (525ms)
  ✓  32 [chromium] › tests/e2e/checkout-consent.spec.ts:3:1 › checkout rejects missing consent even after browser validation is bypassed (1.5s)
  ✓  33 [chromium] › tests/e2e/checkout-journey.spec.ts:4:3 › Full Checkout & Order Confirmation E2E › completes end-to-end checkout and lands on order confirmation (1.2s)
  ✓  34 [chromium] › tests/e2e/checkout-payment-states.spec.ts:27:3 › Checkout payment states (ISS-105 client half) › renders the translated payment_failed banner and keeps the form retryable (787ms)
  ✓  35 [chromium] › tests/e2e/checkout-payment-states.spec.ts:41:3 › Checkout payment states (ISS-105 client half) › renders the translated payment_pending banner (783ms)
  ✓  36 [chromium] › tests/e2e/checkout-payment-states.spec.ts:51:3 › Checkout payment states (ISS-105 client half) › ignores payment params outside the allowlist (664ms)
  ✓  37 [chromium] › tests/e2e/checkout-payment-states.spec.ts:57:3 › Checkout payment states (ISS-105 client half) › unconfigured checkout lands on confirmation with the not-configured notice (1.2s)
  ✓  38 [chromium] › tests/e2e/contact-admin.spec.ts:24:3 › Contact inbox (ISS-167) › submitting the contact form persists the enquiry and it reaches the admin inbox (1.3s)
  ✓  39 [chromium] › tests/e2e/contact-admin.spec.ts:70:3 › Contact inbox (ISS-167) › honeypot submissions are dropped silently and never stored (1.3s)
  ✓  40 [chromium] › tests/e2e/iss-202-forms.spec.ts:13:1 › registration retains required fields and password validation (503ms)
  ✓  41 [chromium] › tests/e2e/iss-202-forms.spec.ts:25:1 › setup remains owner-only and renders its disclaimer (1.5s)
  ✓  42 [chromium] › tests/e2e/iss-202-forms.spec.ts:37:1 › admin creates a product with extended fields (1.2s)
  ✓  43 [chromium] › tests/e2e/legal-pages.spec.ts:18:5 › Public legal documents (LEG-AC-02–05/11) › renders all six en documents with explicit draft status and footer links (1.2s)
  ✓  44 [chromium] › tests/e2e/legal-pages.spec.ts:18:5 › Public legal documents (LEG-AC-02–05/11) › renders all six es-MX documents with explicit draft status and footer links (1.2s)
  ✓  45 [chromium] › tests/e2e/legal-pages.spec.ts:42:3 › Public legal documents (LEG-AC-02–05/11) › preserves cookie preferences after moving the document to server rendering (535ms)
  ✓  46 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:29:3 › Newsletter unsubscribe (ISS-127) › GET shows a masked confirmation without mutating; POST is idempotent (1.1s)
  ✓  47 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:80:3 › Newsletter unsubscribe (ISS-127) › reports an address that was never subscribed as nothing to do (548ms)
  ✓  48 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:91:3 › Newsletter unsubscribe (ISS-127) › rejects a tampered token with its own explanation (354ms)
  ✓  49 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:103:3 › Newsletter unsubscribe (ISS-127) › explains an expired link instead of failing silently (364ms)
  ✓  50 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:119:3 › Newsletter unsubscribe (ISS-127) › is not indexable (153ms)
  ✓  51 [chromium] › tests/e2e/seo-metadata.spec.ts:10:3 › SEO metadata, sitemap & robots (ISS-114) › serves /sitemap.xml with locale-prefixed product URLs and lastmod (105ms)
  ✓  52 [chromium] › tests/e2e/seo-metadata.spec.ts:25:3 › SEO metadata, sitemap & robots (ISS-114) › serves /robots.txt with the sensitive-route policy and sitemap reference (90ms)
  ✓  53 [chromium] › tests/e2e/seo-metadata.spec.ts:43:3 › SEO metadata, sitemap & robots (ISS-114) › PDP renders Product+Breadcrumb JSON-LD and OG/Twitter/canonical metadata (539ms)
  ✓  54 [chromium] › tests/e2e/seo-metadata.spec.ts:103:3 › SEO metadata, sitemap & robots (ISS-114) › catalog has one heading and ItemList in SSR and the settled DOM (908ms)
  ✓  55 [chromium] › tests/e2e/seo-metadata.spec.ts:119:3 › SEO metadata, sitemap & robots (ISS-114) › newsletter submit shows the success state (739ms)
  ✓  56 [chromium] › tests/e2e/storefront.spec.ts:5:3 › Storefront Purchasing Journey & Cart Drawer E2E › navigates landing page, views rich PDP, adds to cart (opening drawer), and visits cart (869ms)
  ✓  57 [chromium] › tests/e2e/storefront.spec.ts:46:3 › Storefront Purchasing Journey & Cart Drawer E2E › renders public institutional & legal pages and submits contact form (2.1s)
  ✓  58 [chromium] › tests/e2e/storefront.spec.ts:89:3 › Storefront Purchasing Journey & Cart Drawer E2E › shows the localized recovery link for an unknown storefront route (442ms)
  ✓  59 [chromium] › tests/e2e/streaming.spec.ts:5:3 › streamed-content assertion readiness › waits for a staged React segment to be removed (114ms)
  ✓  60 [chromium] › tests/e2e/streaming.spec.ts:15:3 › streamed-content assertion readiness › does not hide persistent duplicate headings or JSON-LD (300ms)
  ✓  61 [chromium] › tests/e2e/theme-fallback.spec.ts:4:3 › Theming fallback (no pack active) › renders the default hero, not a slot override (369ms)
  -  62 [chromium] › tests/e2e/theme-override.spec.ts:6:3 › Theming override (THEME_PACKS active) › renders the registered hero slot override
  ✓  63 [chromium] › tests/e2e/theme-token-contract.spec.ts:46:3 › Generated theme token runtime contract › server cookies switch shell and controls across presets/modes and survive reload without style injection (646ms)
  ✓  64 [chromium] › tests/e2e/theme-token-contract.spec.ts:88:3 › Generated theme token runtime contract › unknown cookies fall back to the configured preset and valid mode defaults (321ms)
  ✓  65 [chromium] › tests/e2e/admin-list-recovery.spec.ts:23:1 › missing admin detail records retain HTTP 404 before any fallback streams (1.8s)
  ✓  66 [chromium] › tests/e2e/admin-list-recovery.spec.ts:38:1 › existing detail records still render after the pre-stream lookup (1.3s)
  ✓  67 [chromium] › tests/e2e/admin-list-recovery.spec.ts:73:1 › retry re-runs the real server query and recovers after the database fault clears (884ms)
  ✓  68 [chromium] › tests/e2e/admin-list-recovery.spec.ts:111:1 › capability denials are HTTP redirects before list loading can stream (557ms)
  ✓  69 [chromium] › tests/e2e/legal-owner.spec.ts:59:1 › owner reviews, edits, withdraws and restores without silently republishing; shared legal DB stays untouched (7.1s)
  ✓  70 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › admin session cannot read either owner page or see owner navigation (827ms)
  ✓  71 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › customer session cannot read either owner page or see owner navigation (661ms)
  ✓  72 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › collaborator session cannot read either owner page or see owner navigation (819ms)
  ✓  73 [chromium] › tests/e2e/legal-outage.spec.ts:7:1 › cold-start legal settings failure keeps statutory disclosure visible instead of assuming MX is off (993ms)


  1) [chromium] › tests/e2e/admin-list-pagination.spec.ts:51:1 › products and orders page real filtered rows; a changed filter resets the page 

    Error: locator.click: Error: strict mode violation: locator('[data-testid="pagination-page"] a[rel="next"]') resolved to 2 elements:
        1) <a rel="next" data-size="sm" data-slot="button" data-state="default" data-variant="outline" href="/en/admin/orders?q=ac02-browser-1796798019508&status=paid&page=2" class="inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control border-control font-medium transition-colors duration-fast ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset disabled:cursor-not-allow…>Next</a> aka getByRole('link', { name: 'Next' })
        2) <a rel="next" data-size="sm" data-slot="button" data-state="default" data-variant="outline" href="/en/admin/orders?q=ac02-browser-1796798019508&status=paid&page=2" class="inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control border-control font-medium transition-colors duration-fast ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset disabled:cursor-not-allow…>Next</a> aka getByText('Next').nth(1)

    Call log:
      - waiting for locator('[data-testid="pagination-page"] a[rel="next"]')


      59 |     const table = page.locator('[data-slot="admin-data-table"]');
      60 |     await expect(table.locator("tbody tr")).toHaveCount(25);
    > 61 |     await page.locator('[data-testid="pagination-page"] a[rel="next"]').click();
         |                                                                         ^
      62 |     await expect(page).toHaveURL(
      63 |       (url) =>
      64 |         url.pathname === `/en/admin/${route}` &&
        at /home/user/com/tests/e2e/admin-list-pagination.spec.ts:61:73

    attachment #1: screenshot (image/png) ──────────────────────────────────────────────────────────
    test-results/admin-list-pagination-prod-42a12-nged-filter-resets-the-page-chromium/test-failed-1.png
    ────────────────────────────────────────────────────────────────────────────────────────────────

    Error Context: test-results/admin-list-pagination-prod-42a12-nged-filter-resets-the-page-chromium/error-context.md

    Error Context: test-results/admin-list-pagination-prod-42a12-nged-filter-resets-the-page-chromium/error-context.md

  1 flaky
    [chromium] › tests/e2e/admin-list-pagination.spec.ts:51:1 › products and orders page real filtered rows; a changed filter resets the page 
  1 skipped
  70 passed (1.5m) | PASS |
| 6b. Themed Override E2E | E2E | 
Running 1 test using 1 worker

  ✓  1 [chromium] › tests/e2e/theme-override.spec.ts:6:3 › Theming override (THEME_PACKS active) › renders the registered hero slot override (717ms)

  1 passed (2.2s) | PASS |

## Architecture & Infrastructure Compliance

- **Database**: PostgreSQL 16 with Drizzle ORM, row-level locking (`SELECT FOR UPDATE`), and durable queue processing (`SKIP LOCKED`).
- **Object Storage**: S3-compatible MinIO adapter with presigned URL download support.
- **Transactional Email**: Mailpit SMTP adapter with MIME parsing and verification test fixtures.
- **Payment Providers**: Stripe & Conekta multi-provider adapter with webhook replay protection ledger (`processed_webhook_events`).
- **AI Deliverables**: Structured OpenAI JSON schema generation with deterministic test fallbacks.
- **Internationalization**: `next-intl` with 100% key and ICU placeholder parity between `en` and `es-MX`.
- **E2E Browser Coverage**: Storefront, Cart, Checkout, Auth, and Admin Backoffice journeys tested in headless Chromium.

~~~
All 9 verification stages (Gates 1, 2, 2b, 2c, 3–6, and 6b) passed with zero mock substitution for real infrastructure claims.
~~~
