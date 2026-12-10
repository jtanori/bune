# command: npx vitest run tests/unit/email-provider.test.ts tests/unit/email-transport.test.ts tests/unit/email-scope-guards.test.ts tests/unit/unsubscribe-token.test.ts tests/unit/newsletter-welcome-fail-closed.test.ts tests/unit/no-pii-logs.test.ts tests/unit/rate-limit-buckets.test.ts
# revision: 9591ea9 (+2 dirty)
# runner: sandbox
# date: 2026-12-09T06:41:43.061Z
# exit: 0

# ISS-127 — LOCAL-EVIDENCE

Capture the least flattering result: failures, skips and infrastructure
errors stay in.

## Command

- **command**: `npx vitest run tests/unit/email-provider.test.ts tests/unit/email-transport.test.ts tests/unit/email-scope-guards.test.ts tests/unit/unsubscribe-token.test.ts tests/unit/newsletter-welcome-fail-closed.test.ts tests/unit/no-pii-logs.test.ts tests/unit/rate-limit-buckets.test.ts`
- **date**: 2026-12-09T06:41:43.061Z
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/newsletter-welcome-fail-closed.test.ts (4 tests) 114ms
 ✓ tests/unit/email-scope-guards.test.ts (6 tests) 63ms
 ✓ tests/unit/email-provider.test.ts (22 tests) 17ms
 ✓ tests/unit/unsubscribe-token.test.ts (19 tests) 7ms
 ✓ tests/unit/rate-limit-buckets.test.ts (11 tests) 3ms
 ✓ tests/unit/no-pii-logs.test.ts (7 tests) 3ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 3ms

 Test Files  7 passed (7)
      Tests  79 passed (79)
   Start at  06:41:41
   Duration  1.32s (transform 253ms, setup 31ms, collect 660ms, tests 211ms, environment 0ms, prepare 168ms)
```

## Appended 2026-12-09T06:41:51.034Z

- **command**: `npx vitest run tests/integration/newsletter-lifecycle.test.ts tests/integration/contact-inbox.test.ts tests/integration/contact-rate-limit.test.ts tests/integration/headless-api.test.ts`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/integration/headless-api.test.ts (12 tests) 1147ms
 ✓ tests/integration/contact-inbox.test.ts (7 tests) 118ms
 ✓ tests/integration/newsletter-lifecycle.test.ts (15 tests) 105ms
 ✓ tests/integration/contact-rate-limit.test.ts (9 tests) 47ms

 Test Files  4 passed (4)
      Tests  43 passed (43)
   Start at  06:41:47
   Duration  3.17s (transform 689ms, setup 27ms, collect 1.36s, tests 1.42s, environment 0ms, prepare 137ms)
```

## Appended 2026-12-09T06:41:54.509Z

- **command**: `RELEASE_AUDIT_SKIP_VERIFY=1 bash scripts/release-audit.sh`
- **exit**: 0

```text
== Release audit: Environment contract ==
[PASS] database-url (block): production database URL is set
[PASS] public-app-url (block): public URL is https
[SKIP] stripe-webhook-secret (block): Stripe is not enabled (STRIPE_SECRET_KEY unset)
[SKIP] conekta-webhook-secret (block): Conekta is not enabled (CONEKTA_PRIVATE_KEY unset)
[PASS] cron-secret (block): CRON_SECRET is set
[PASS] maintenance-mode (warn): MAINTENANCE_MODE is off (default)
[PASS] s3-credentials (block): S3 credentials are set
[WARN] s3-endpoint (warn): S3_ENDPOINT points at localhost; production should use a managed endpoint
[PASS] email-transport (block): production email transport: resend
[PASS] contact-email (block): CONTACT_EMAIL is set
[PASS] unsubscribe-secret (block): UNSUBSCRIBE_SECRET is set
[WARN] smtp-host (warn): SMTP_HOST points at localhost; no transport reads it, so this only matters if you intend to switch to SMTP
[WARN] llm-config (warn): LLM_API_KEY is unset; AI deliverables fall back to deterministic output
[WARN] analytics (warn): No analytics/monitoring key is configured (optional)
Environment contract: passed
== Release audit: Security smoke ==
[PASS] log-hygiene (block): No console output references secrets
[PASS] openai-boundary (block): OPENAI_* env access stays in llm-config.ts
[PASS] committed-credentials (block): No credential files are tracked
[PASS] localhost-config (block): No localhost service URLs in src/config
Security smoke: passed
== Release audit: Migration safety ==
[PASS] migration-journal (block): 13 journal entries match their SQL + snapshot files
[PASS] migration-phase (block): Every non-legacy migration declares expand or contract
[PASS] migration-destructive-ops (block): No unphased destructive/blocking statements
[PASS] migration-url (warn): Migration URL uses a direct endpoint (localhost/commerce)
[PASS] migration-applied (block): All 13 journaled migrations are applied
Migration safety: passed
== Release audit: Verification debt ==
[PASS] verification-debt (block): No open verification-debt rows
Verification debt: passed
== Release audit: Legal compliance ==
[PASS] en/legal-database (warn): Database available
[PASS] en/legal-settings (warn): Mode read from settings
[PASS] en/legal-mode (warn): Known compliance mode
[PASS] en/legal-packs (warn): All enabled packs registered
[PASS] es-MX/legal-database (warn): Database available
[PASS] es-MX/legal-settings (warn): Mode read from settings
[PASS] es-MX/legal-mode (warn): Known compliance mode
[PASS] es-MX/legal-packs (warn): All enabled packs registered
Legal compliance: passed
Release audit passed; report written to reports/release-audit.md
```

## Appended 2026-12-09T06:42:07.019Z

- **command**: `npx playwright test tests/e2e/newsletter-unsubscribe.spec.ts tests/e2e/contact-admin.spec.ts`
- **exit**: 0

```text

Running 7 tests using 1 worker

  ✓  1 [chromium] › tests/e2e/contact-admin.spec.ts:24:3 › Contact inbox (ISS-167) › submitting the contact form persists the enquiry and it reaches the admin inbox (2.0s)
  ✓  2 [chromium] › tests/e2e/contact-admin.spec.ts:70:3 › Contact inbox (ISS-167) › honeypot submissions are dropped silently and never stored (1.5s)
  ✓  3 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:29:3 › Newsletter unsubscribe (ISS-127) › GET shows a masked confirmation without mutating; POST is idempotent (1.1s)
  ✓  4 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:80:3 › Newsletter unsubscribe (ISS-127) › reports an address that was never subscribed as nothing to do (515ms)
  ✓  5 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:91:3 › Newsletter unsubscribe (ISS-127) › rejects a tampered token with its own explanation (358ms)
  ✓  6 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:103:3 › Newsletter unsubscribe (ISS-127) › explains an expired link instead of failing silently (389ms)
  ✓  7 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:119:3 › Newsletter unsubscribe (ISS-127) › is not indexable (96ms)

  7 passed (7.7s)
```

## Appended 2026-12-09T06:47:14.890Z

- **command**: `bash scripts/verify.sh`
- **exit**: 0

```text
==========================================================
  COMMERCE STARTER - UNIVERSAL VERIFICATION GATEKEEPER
==========================================================
Timestamp: 2026-12-09 06:42:11 UTC
--> Running Gate 1: TypeScript Strict Typecheck...

> commerce-starter@0.1.0 typecheck
> tsc --noEmit

    ✓ Typecheck Passed
--> Running Gate 2: ESLint...

> commerce-starter@0.1.0 lint
> bash scripts/lint.sh

    ✓ Lint Passed
--> Running Gate 2b: Component Catalog Freshness...

> commerce-starter@0.1.0 catalog:check
> tsx scripts/generate-component-catalog.ts --check

[catalog] OK
    ✓ Component Catalog Freshness Passed
--> Running Gate 2c: Design-System Audit + Theme CSS Freshness...

> commerce-starter@0.1.0 audit:design-system
> tsx scripts/audit/design-system.ts --error

[design-system] palette: 27 finding(s)
[design-system] inline-style: 3 finding(s)
[design-system] raw-element: 26 finding(s)
[design-system] surface-size: 2 finding(s)
[design-system] mode=error newErrors=0 warnings=0 report=reports/design-system-audit.md

> commerce-starter@0.1.0 theme:check
> tsx scripts/generate-theme-css.ts --check

Theme CSS is current (75439 bytes; 8106 bytes gzip).
    ✓ Design-System Audit Passed
--> Running Gate 3: Vitest Unit Suite...

> commerce-starter@0.1.0 test:unit
> vitest run tests/unit


 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/email.test.ts (6 tests) 596ms
   ✓ Email sender resolution (ISS-182) > passes the sender resolved from settings through to the transport  542ms
 ✓ tests/unit/design-tokens.test.ts (276 tests) 264ms
 ✓ tests/unit/admin-list-pagination.test.tsx (48 tests) 103ms
 ✓ tests/unit/newsletter-welcome-fail-closed.test.ts (4 tests) 45ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 94ms
 ✓ tests/unit/surfaces/admin-contract.test.tsx (65 tests) 75ms
 ✓ tests/unit/email-scope-guards.test.ts (6 tests) 54ms
 ✓ tests/unit/component-catalog.test.ts (9 tests) 38ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 36ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 36ms
 ✓ tests/unit/i18n.test.ts (4 tests) 35ms
 ✓ tests/unit/surfaces/palette-gate.test.ts (18 tests) 27ms
 ✓ tests/unit/empty-states/states.test.tsx (40 tests) 23ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 18ms
 ✓ tests/unit/components/form-controls.test.tsx (50 tests) 23ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 16ms
 ✓ tests/unit/components/atom-contract.test.ts (16 tests) 17ms
 ✓ tests/unit/storefront-slot-usage.test.ts (14 tests) 17ms
 ✓ tests/unit/availability-time.test.ts (15 tests) 17ms
 ✓ tests/unit/email-provider.test.ts (22 tests) 11ms
 ✓ tests/unit/iss-202-form-rendering.test.tsx (5 tests) 17ms
 ✓ tests/unit/headless-cors.test.ts (8 tests) 16ms
 ✓ tests/unit/product-create-action.test.ts (13 tests) 10ms
 ✓ tests/unit/empty-states/image-upload.test.ts (31 tests) 11ms
 ✓ tests/unit/components/button.test.tsx (33 tests) 13ms
 ✓ tests/unit/pdp-split.test.tsx (5 tests) 10ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 22ms
 ✓ tests/unit/components/structure.test.tsx (19 tests) 10ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 8ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 7ms
 ✓ tests/unit/push-env.test.ts (33 tests) 11ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 9ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 8ms
 ✓ tests/unit/release-audit-checks.test.ts (29 tests) 9ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 8ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 9ms
 ✓ tests/unit/commerce-screen-defaults.test.tsx (19 tests) 13ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 8ms
 ✓ tests/unit/product-create-page.test.ts (2 tests) 9ms
 ✓ tests/unit/theming.test.ts (4 tests) 7ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 4ms
 ✓ tests/unit/unsubscribe-token.test.ts (19 tests) 7ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 7ms
 ✓ tests/unit/seo.test.ts (18 tests) 5ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 6ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 4ms
 ✓ tests/unit/rejection-limiter.test.ts (3 tests) 5ms
 ✓ tests/unit/newsletter-csv.test.ts (9 tests) 3ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 5ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 6ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 4ms
 ✓ tests/unit/no-pii-logs.test.ts (7 tests) 4ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 7ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 2ms
 ✓ tests/unit/rate-limit-buckets.test.ts (11 tests) 2ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 3ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 3ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 3ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/contact-inbox.test.ts (11 tests) 2ms
 ✓ tests/unit/session-token.test.ts (10 tests) 2ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/design-system-gate.test.ts (6 tests) 2ms
 ✓ tests/unit/availability-windows.test.ts (10 tests) 2ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/components/cn.test.ts (8 tests) 2ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 1ms
 ✓ tests/unit/logger.test.ts (2 tests) 2ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 3ms
 ✓ tests/unit/upgrade-cache-invalidation.test.ts (2 tests) 2ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/pricing.test.ts (7 tests) 2ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 2ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/order-proof-env-guard.test.ts (6 tests) 1ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 1ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 1ms
 ✓ tests/unit/session-revocation-form.test.tsx (1 test) 1ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/surfaces/setup-nav-badge.test.ts (5 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/settings-form-labels.test.tsx (4 tests) 1ms
 ✓ tests/unit/store-policy.test.ts (3 tests) 1ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 0ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 0ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  106 passed (106)
      Tests  1441 passed (1441)
   Start at  06:42:33
   Duration  6.37s (transform 1.93s, setup 129ms, collect 3.26s, tests 1.91s, environment 3ms, prepare 101ms)

    ✓ Unit Tests Passed
--> Running Gate 4: Vitest Integration Suite (Live Containers)...

> commerce-starter@0.1.0 test:integration
> vitest run tests/integration


 RUN  v3.2.7 /home/user/com

 ✓ tests/integration/legal-release.test.ts (7 tests) 8101ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > exits zero for demo drafts and one for the same live fixture, with a report  848ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > blocks missing MX fields, placeholders and unreviewed publications, then passes complete reviewed live data  970ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > returns BLOCK for unreachable DB or missing settings instead of inventing demo mode  790ms
   ✓ ISS-126 real CLI mode fixtures and release propagation > release-audit writes the legal BLOCK section and exits nonzero; existing gates still execute  5366ms
 ✓ tests/integration/legal-bootstrap.test.ts (3 tests) 2540ms
   ✓ ISS-126 review: real 0006 bootstrap before backup/migration > passes complete preflight with a recorded deferral, not demo/launch clearance, for pending 0007/0008  830ms
   ✓ ISS-126 review: real 0006 bootstrap before backup/migration > makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS  1491ms
 ✓ tests/integration/release-audit.test.ts (4 tests) 1405ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > security-smoke exits 1 on a seeded secret log and 0 on a clean tree  386ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > migration-safety fixture exits 1 without an allow-destructive comment and 0 with it  347ms
   ✓ Integration: release audit negative paths (REL-AC-01..04) > verification-debt exits 1 with an open row and 0 when empty  383ms
 ✓ tests/integration/headless-api.test.ts (12 tests) 1162ms
 ✓ tests/integration/checkout-consent.test.ts (17 tests) 752ms
 ✓ tests/integration/admin-list-pagination.test.tsx (17 tests) 667ms
 ✓ tests/integration/auth-mfa.test.ts (5 tests) 446ms
 ✓ tests/integration/legal-documents.test.ts (8 tests) 479ms
   ✓ Integration: legal documents (LEG-AC-01/07/08/09) > falls back on a real unavailable database without presenting it as release-ready  379ms
 ✓ tests/integration/seeded-users.test.ts (5 tests) 349ms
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

 ✓ tests/integration/booking-email.test.ts (6 tests) 369ms
 ✓ tests/integration/session-revocation-race.test.ts (7 tests) 296ms
 ✓ tests/integration/session-revocation.test.ts (9 tests) 282ms
 ✓ tests/integration/auth.test.ts (5 tests) 229ms
 ✓ tests/integration/auth-session.test.ts (3 tests) 182ms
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

 ✓ tests/integration/catalog.test.ts (5 tests) 173ms
 ✓ tests/integration/legal-admin.test.ts (9 tests) 177ms
 ✓ tests/integration/ai-deliverables-cost-controls.test.ts (6 tests) 155ms
 ✓ tests/integration/contact-inbox.test.ts (7 tests) 110ms
 ✓ tests/integration/newsletter-lifecycle.test.ts (15 tests) 110ms
 ✓ tests/integration/worker-route.test.ts (1 test) 126ms
 ✓ tests/integration/admin-actions.test.ts (22 tests) 83ms
 ✓ tests/integration/cart.test.ts (2 tests) 79ms
 ✓ tests/integration/newsletter.test.ts (8 tests) 68ms
 ✓ tests/integration/session-signing.test.ts (6 tests) 69ms
 ✓ tests/integration/payments-checkout.test.ts (2 tests) 75ms
 ✓ tests/integration/product-customizations.test.ts (5 tests) 71ms
 ✓ tests/integration/conekta-webhook-secret.test.ts (2 tests) 46ms
 ✓ tests/integration/settings-configuration.test.ts (15 tests) 56ms
 ✓ tests/integration/payments.test.ts (2 tests) 56ms
 ✓ tests/integration/webhooks.test.ts (2 tests) 49ms
 ✓ tests/integration/ai-deliverables.test.ts (1 test) 59ms
 ✓ tests/integration/deliverables.test.ts (1 test) 48ms
 ✓ tests/integration/admin-rbac.test.ts (1 test) 48ms
 ✓ tests/integration/owner-governance.test.ts (6 tests) 44ms
 ✓ tests/integration/contact-rate-limit.test.ts (9 tests) 36ms
 ✓ tests/integration/dashboard-sprint0.test.ts (8 tests) 49ms
 ✓ tests/integration/booking-engine.test.ts (1 test) 41ms
 ✓ tests/integration/storage.test.ts (1 test) 37ms
 ✓ tests/integration/product-image-contract.test.ts (3 tests) 30ms
 ✓ tests/integration/checkout.test.ts (1 test) 30ms
 ✓ tests/integration/email.test.ts (1 test) 29ms
 ✓ tests/integration/collaborators.test.ts (2 tests) 24ms
 ✓ tests/integration/owner-bootstrap.test.ts (5 tests) 24ms
 ✓ tests/integration/surfaces/storefront-contract.test.tsx (34 tests) 16ms
 ✓ tests/integration/booking-reminders.test.ts (1 test) 20ms
 ✓ tests/integration/jobs.test.ts (2 tests) 16ms
 ✓ tests/integration/inventory.test.ts (3 tests) 15ms
 ✓ tests/integration/checkout-identity.test.ts (3 tests) 10ms
 ✓ tests/integration/maintenance-mode.test.ts (7 tests) 11ms
 ✓ tests/integration/post-payment-jobs.test.ts (1 test) 7ms
 ✓ tests/integration/booking-expiry.test.ts (1 test) 6ms
 ✓ tests/integration/db.test.ts (4 tests) 5ms
 ✓ tests/integration/admin-product.test.ts (1 test) 4ms

 Test Files  53 passed (53)
      Tests  314 passed (314)
   Start at  06:42:47
   Duration  23.14s (transform 1.68s, setup 103ms, collect 2.98s, tests 19.37s, environment 2ms, prepare 80ms)

    ✓ Integration Tests Passed
--> Running Gate 5: Next.js Production Build...

> commerce-starter@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 55ms

  Creating an optimized production build ...
✓ Compiled successfully in 2.1s
  Running TypeScript ...
  Finished TypeScript in 8.3s ...
  Collecting page data using 1 worker ...
  Generating static pages using 1 worker (0/22) ...
  Generating static pages using 1 worker (5/22) 
  Generating static pages using 1 worker (10/22) 
  Generating static pages using 1 worker (16/22) 
✓ Generating static pages using 1 worker (22/22) in 126ms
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
ƒ  (Dynamic)  server-rendered on demand

    ✓ Production Build Passed
--> Running Gate 6: Playwright End-to-End Suite...

Running 72 tests using 1 worker

  ✓   1 [chromium] › tests/e2e/admin-configuration.spec.ts:20:3 › Admin configuration E2E (ISS-182) › renders the three tiers and shows where each value comes from (1.7s)
  ✓   2 [chromium] › tests/e2e/admin-configuration.spec.ts:44:3 › Admin configuration E2E (ISS-182) › saves a budget change and applies it on the next request (2.3s)
  ✓   3 [chromium] › tests/e2e/admin-configuration.spec.ts:75:3 › Admin configuration E2E (ISS-182) › the module switch follows the stored value, not the environment (2.3s)
  ✓   4 [chromium] › tests/e2e/admin-configuration.spec.ts:111:3 › Admin configuration E2E (ISS-182) › rejects an out-of-range value and does not persist it (1.2s)
  ✓   5 [chromium] › tests/e2e/admin-configuration.spec.ts:123:3 › Admin configuration E2E (ISS-182) › the setup wizard surfaces the seeded configuration for review (1.4s)
  ✓   6 [chromium] › tests/e2e/admin-inventory.spec.ts:4:3 › Admin Backoffice Inventory Adjustment E2E › authenticates as admin, navigates to inventory, and updates stock level (939ms)
  ✘   7 [chromium] › tests/e2e/admin-list-pagination.spec.ts:51:1 › products and orders page real filtered rows; a changed filter resets the page (3.0s)
  ✓   8 [chromium] › tests/e2e/admin-list-pagination.spec.ts:51:1 › products and orders page real filtered rows; a changed filter resets the page (retry #1) (4.5s)
  ✓   9 [chromium] › tests/e2e/admin-list-pagination.spec.ts:80:1 › pending list query streams the loading contract on page/filter navigation (2.1s)
  ✓  10 [chromium] › tests/e2e/admin-list-pagination.spec.ts:116:1 › query failure renders a recoverable list error, not empty or SQL details (1.4s)
  ✓  11 [chromium] › tests/e2e/admin-ops.spec.ts:20:3 › Admin ops screens E2E (ISS-117 P2/P3) › admin sees sessions, customers, jobs, deliverables, newsletter (2.7s)
  ✓  12 [chromium] › tests/e2e/admin-ops.spec.ts:67:3 › Admin ops screens E2E (ISS-117 P2/P3) › the LLM costs page redirects anonymous visitors to login (319ms)
  ✓  13 [chromium] › tests/e2e/admin-ops.spec.ts:72:3 › Admin ops screens E2E (ISS-117 P2/P3) › collaborators are denied every ops screen (2.2s)
  ✓  14 [chromium] › tests/e2e/admin-order-detail.spec.ts:63:3 › Admin order detail E2E › finds, views, fulfills, and cancels an order (1.5s)
  ✓  15 [chromium] › tests/e2e/admin-product-prompts.spec.ts:17:3 › Admin product edit — Prompts tab E2E › renders 5 drafts and supports copy + download (1.3s)
  ✓  16 [chromium] › tests/e2e/admin-product-prompts.spec.ts:66:3 › Admin product edit — Prompts tab E2E › denies collaborators the product edit screens (835ms)
  ✓  17 [chromium] › tests/e2e/admin-sessions-filter.spec.ts:23:3 › sessions filter follows the URL › clearing the filter also clears the select (1.3s)
  ✓  18 [chromium] › tests/e2e/admin-sessions-filter.spec.ts:37:3 › sessions filter follows the URL › submitting after a clear does not resurrect the old filter (1.5s)
  ✓  19 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:28:3 › admin setup reminder (ISS-216) › the owner sees a labelled setup badge, not a bare dot (733ms)
  ✓  20 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:40:3 › admin setup reminder (ISS-216) › the setup badge never claims completion when setup is unfinished (663ms)
  ✓  21 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:47:3 › admin setup reminder (ISS-216) › keeps the original data-incomplete marker on the setup link (632ms)
  ✓  22 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:54:3 › admin setup reminder (ISS-216) › the setup link still navigates and stays owner-only (2.7s)
  ✓  23 [chromium] › tests/e2e/admin-setup-reminder.spec.ts:62:3 › admin setup reminder (ISS-216) › a non-owner never sees the setup entry at all (969ms)
  ✓  24 [chromium] › tests/e2e/admin.spec.ts:5:3 › Admin Backoffice E2E › allows admin to log in and view inventory dashboard (627ms)
  ✓  25 [chromium] › tests/e2e/admin.spec.ts:17:3 › Admin Backoffice E2E › density control applies compact mode and persists it across reloads (881ms)
  ✓  26 [chromium] › tests/e2e/auth.spec.ts:4:3 › Authentication E2E › allows customer to log in and redirects appropriately (598ms)
  ✓  27 [chromium] › tests/e2e/auth.spec.ts:16:3 › Authentication E2E › rejects unauthorized access to admin dashboard (289ms)
  ✓  28 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:17:3 › Catalog sale pricing & attribute facets (ISS-113) › shows a sale badge on the discounted seeded product card (922ms)
  ✓  29 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:29:3 › Catalog sale pricing & attribute facets (ISS-113) › shows no sale badge on a product without a compare-at price (931ms)
  ✓  30 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:38:3 › Catalog sale pricing & attribute facets (ISS-113) › filters the catalog by public attribute facets (1.5s)
  ✓  31 [chromium] › tests/e2e/catalog-sale-attributes.spec.ts:57:3 › Catalog sale pricing & attribute facets (ISS-113) › PDP renders the sale block and the attributes spec list (387ms)
  ✓  32 [chromium] › tests/e2e/checkout-consent.spec.ts:3:1 › checkout rejects missing consent even after browser validation is bypassed (1.5s)
  ✓  33 [chromium] › tests/e2e/checkout-journey.spec.ts:4:3 › Full Checkout & Order Confirmation E2E › completes end-to-end checkout and lands on order confirmation (1.1s)
  ✓  34 [chromium] › tests/e2e/checkout-payment-states.spec.ts:27:3 › Checkout payment states (ISS-105 client half) › renders the translated payment_failed banner and keeps the form retryable (684ms)
  ✓  35 [chromium] › tests/e2e/checkout-payment-states.spec.ts:41:3 › Checkout payment states (ISS-105 client half) › renders the translated payment_pending banner (824ms)
  ✓  36 [chromium] › tests/e2e/checkout-payment-states.spec.ts:51:3 › Checkout payment states (ISS-105 client half) › ignores payment params outside the allowlist (703ms)
  ✓  37 [chromium] › tests/e2e/checkout-payment-states.spec.ts:57:3 › Checkout payment states (ISS-105 client half) › unconfigured checkout lands on confirmation with the not-configured notice (1.1s)
  ✓  38 [chromium] › tests/e2e/contact-admin.spec.ts:24:3 › Contact inbox (ISS-167) › submitting the contact form persists the enquiry and it reaches the admin inbox (1.3s)
  ✓  39 [chromium] › tests/e2e/contact-admin.spec.ts:70:3 › Contact inbox (ISS-167) › honeypot submissions are dropped silently and never stored (1.3s)
  ✓  40 [chromium] › tests/e2e/iss-202-forms.spec.ts:13:1 › registration retains required fields and password validation (469ms)
  ✓  41 [chromium] › tests/e2e/iss-202-forms.spec.ts:25:1 › setup remains owner-only and renders its disclaimer (1.3s)
  ✓  42 [chromium] › tests/e2e/iss-202-forms.spec.ts:37:1 › admin creates a product with extended fields (1.1s)
  ✓  43 [chromium] › tests/e2e/legal-pages.spec.ts:18:5 › Public legal documents (LEG-AC-02–05/11) › renders all six en documents with explicit draft status and footer links (1.3s)
  ✓  44 [chromium] › tests/e2e/legal-pages.spec.ts:18:5 › Public legal documents (LEG-AC-02–05/11) › renders all six es-MX documents with explicit draft status and footer links (1.2s)
  ✓  45 [chromium] › tests/e2e/legal-pages.spec.ts:42:3 › Public legal documents (LEG-AC-02–05/11) › preserves cookie preferences after moving the document to server rendering (490ms)
  ✓  46 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:29:3 › Newsletter unsubscribe (ISS-127) › GET shows a masked confirmation without mutating; POST is idempotent (942ms)
  ✓  47 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:80:3 › Newsletter unsubscribe (ISS-127) › reports an address that was never subscribed as nothing to do (525ms)
  ✓  48 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:91:3 › Newsletter unsubscribe (ISS-127) › rejects a tampered token with its own explanation (340ms)
  ✓  49 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:103:3 › Newsletter unsubscribe (ISS-127) › explains an expired link instead of failing silently (373ms)
  ✓  50 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:119:3 › Newsletter unsubscribe (ISS-127) › is not indexable (102ms)
  ✓  51 [chromium] › tests/e2e/seo-metadata.spec.ts:10:3 › SEO metadata, sitemap & robots (ISS-114) › serves /sitemap.xml with locale-prefixed product URLs and lastmod (86ms)
  ✓  52 [chromium] › tests/e2e/seo-metadata.spec.ts:25:3 › SEO metadata, sitemap & robots (ISS-114) › serves /robots.txt with the sensitive-route policy and sitemap reference (91ms)
  ✓  53 [chromium] › tests/e2e/seo-metadata.spec.ts:43:3 › SEO metadata, sitemap & robots (ISS-114) › PDP renders Product+Breadcrumb JSON-LD and OG/Twitter/canonical metadata (422ms)
  ✓  54 [chromium] › tests/e2e/seo-metadata.spec.ts:103:3 › SEO metadata, sitemap & robots (ISS-114) › catalog has one heading and ItemList in SSR and the settled DOM (918ms)
  ✓  55 [chromium] › tests/e2e/seo-metadata.spec.ts:119:3 › SEO metadata, sitemap & robots (ISS-114) › newsletter submit shows the success state (723ms)
  ✓  56 [chromium] › tests/e2e/storefront.spec.ts:5:3 › Storefront Purchasing Journey & Cart Drawer E2E › navigates landing page, views rich PDP, adds to cart (opening drawer), and visits cart (918ms)
  ✓  57 [chromium] › tests/e2e/storefront.spec.ts:46:3 › Storefront Purchasing Journey & Cart Drawer E2E › renders public institutional & legal pages and submits contact form (2.2s)
  ✓  58 [chromium] › tests/e2e/storefront.spec.ts:89:3 › Storefront Purchasing Journey & Cart Drawer E2E › shows the localized recovery link for an unknown storefront route (435ms)
  ✓  59 [chromium] › tests/e2e/streaming.spec.ts:5:3 › streamed-content assertion readiness › waits for a staged React segment to be removed (112ms)
  ✓  60 [chromium] › tests/e2e/streaming.spec.ts:15:3 › streamed-content assertion readiness › does not hide persistent duplicate headings or JSON-LD (297ms)
  ✓  61 [chromium] › tests/e2e/theme-fallback.spec.ts:4:3 › Theming fallback (no pack active) › renders the default hero, not a slot override (374ms)
  -  62 [chromium] › tests/e2e/theme-override.spec.ts:6:3 › Theming override (THEME_PACKS active) › renders the registered hero slot override
  ✓  63 [chromium] › tests/e2e/theme-token-contract.spec.ts:46:3 › Generated theme token runtime contract › server cookies switch shell and controls across presets/modes and survive reload without style injection (716ms)
  ✓  64 [chromium] › tests/e2e/theme-token-contract.spec.ts:88:3 › Generated theme token runtime contract › unknown cookies fall back to the configured preset and valid mode defaults (350ms)
  ✓  65 [chromium] › tests/e2e/admin-list-recovery.spec.ts:23:1 › missing admin detail records retain HTTP 404 before any fallback streams (1.7s)
  ✓  66 [chromium] › tests/e2e/admin-list-recovery.spec.ts:38:1 › existing detail records still render after the pre-stream lookup (1.1s)
  ✓  67 [chromium] › tests/e2e/admin-list-recovery.spec.ts:73:1 › retry re-runs the real server query and recovers after the database fault clears (791ms)
  ✓  68 [chromium] › tests/e2e/admin-list-recovery.spec.ts:111:1 › capability denials are HTTP redirects before list loading can stream (536ms)
  ✓  69 [chromium] › tests/e2e/legal-owner.spec.ts:59:1 › owner reviews, edits, withdraws and restores without silently republishing; shared legal DB stays untouched (7.6s)
  ✓  70 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › admin session cannot read either owner page or see owner navigation (871ms)
  ✓  71 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › customer session cannot read either owner page or see owner navigation (715ms)
  ✓  72 [chromium] › tests/e2e/legal-owner.spec.ts:175:3 › collaborator session cannot read either owner page or see owner navigation (967ms)
  ✓  73 [chromium] › tests/e2e/legal-outage.spec.ts:7:1 › cold-start legal settings failure keeps statutory disclosure visible instead of assuming MX is off (960ms)


  1) [chromium] › tests/e2e/admin-list-pagination.spec.ts:51:1 › products and orders page real filtered rows; a changed filter resets the page 

    Error: locator.click: Error: strict mode violation: locator('[data-testid="pagination-page"] a[rel="next"]') resolved to 2 elements:
        1) <a rel="next" data-size="sm" data-slot="button" data-state="default" data-variant="outline" href="/en/admin/orders?q=ac02-browser-1796798648750&status=paid&page=2" class="inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control border-control font-medium transition-colors duration-fast ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset disabled:cursor-not-allow…>Next</a> aka getByRole('link', { name: 'Next' })
        2) <a rel="next" data-size="sm" data-slot="button" data-state="default" data-variant="outline" href="/en/admin/orders?q=ac02-browser-1796798648750&status=paid&page=2" class="inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control border-control font-medium transition-colors duration-fast ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset disabled:cursor-not-allow…>Next</a> aka getByText('Next').nth(1)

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
  70 passed (1.5m)
    ✓ E2E Tests Passed
--> Running Gate 6b: Themed End-to-End Suite (THEME_PACKS=atelier-sample)...

Running 1 test using 1 worker

  ✓  1 [chromium] › tests/e2e/theme-override.spec.ts:6:3 › Theming override (THEME_PACKS active) › renders the registered hero slot override (708ms)

  1 passed (2.3s)
    ✓ Themed E2E Passed

==========================================================
  🎉 ALL 9 VERIFICATION STAGES PASSED! Verification written to reports/FINAL_RELEASE_REPORT.md (copied to reports/latest.md)
==========================================================
```

## Appended 2026-12-09T06:47:21.038Z

- **command**: `bash /tmp/resend-smoke.sh`
- **exit**: 3

```text
BLOCKED: RESEND_API_KEY is not set in this environment.
A live Resend delivery cannot be proven without a real key; the provider
contract is covered by tests/unit/email-provider.test.ts (request shape,
reply_to mapping, fail-closed without key) against a stubbed fetch.
```

## Appended 2026-12-09T07:07:20.111Z

- **command**: `gh run view 48246666016 --json status,conclusion,jobs`
- **exit**: 0

```text
{"conclusion":"success","jobs":[{"completedAt":"2026-12-09T06:48:44Z","conclusion":"success","databaseId":148106738767,"name":"Issue linkage (PR only)","startedAt":"2026-12-09T06:48:26Z","status":"completed","steps":[{"conclusion":"success","name":"Set up job","number":1,"status":"completed"},{"conclusion":"success","name":"Checkout Repository","number":2,"status":"completed"},{"conclusion":"success","name":"Check the PR body for a closing keyword","number":3,"status":"completed"},{"conclusion":"success","name":"Post Checkout Repository","number":6,"status":"completed"},{"conclusion":"success","name":"Complete job","number":7,"status":"completed"}],"url":"https://github.com/jtanori/com/actions/runs/48246666016/job/148106738767"},{"completedAt":"2026-12-09T06:48:44Z","conclusion":"success","databaseId":148106739074,"name":"Migration rehearsal","startedAt":"2026-12-09T06:48:27Z","status":"completed","steps":[{"conclusion":"success","name":"Set up job","number":1,"status":"completed"},{"conclusion":"success","name":"Checkout Repository","number":2,"status":"completed"},{"conclusion":"success","name":"Setup Node.js 20","number":3,"status":"completed"},{"conclusion":"success","name":"Start PostgreSQL","number":4,"status":"completed"},{"conclusion":"success","name":"Install Dependencies","number":5,"status":"completed"},{"conclusion":"success","name":"Wait for PostgreSQL Readiness","number":6,"status":"completed"},{"conclusion":"success","name":"Apply migrations to a fresh database","number":7,"status":"completed"},{"conclusion":"success","name":"Verify applied count and annotations","number":8,"status":"completed"},{"conclusion":"success","name":"Post Setup Node.js 20","number":15,"status":"completed"},{"conclusion":"success","name":"Post Checkout Repository","number":16,"status":"completed"},{"conclusion":"success","name":"Complete job","number":17,"status":"completed"}],"url":"https://github.com/jtanori/com/actions/runs/48246666016/job/148106739074"},{"completedAt":"2026-12-09T06:48:44Z","conclusion":"success","databaseId":148106739089,"name":"Secret scan (gitleaks)","startedAt":"2026-12-09T06:48:27Z","status":"completed","steps":[{"conclusion":"success","name":"Set up job","number":1,"status":"completed"},{"conclusion":"success","name":"Checkout Repository","number":2,"status":"completed"},{"conclusion":"success","name":"Install gitleaks CLI","number":3,"status":"completed"},{"conclusion":"success","name":"Run gitleaks","number":4,"status":"completed"},{"conclusion":"skipped","name":"Annotate findings","number":5,"status":"completed"},{"conclusion":"success","name":"Upload SARIF","number":6,"status":"completed"},{"conclusion":"success","name":"Post Checkout Repository","number":12,"status":"completed"},{"conclusion":"success","name":"Complete job","number":13,"status":"completed"}],"url":"https://github.com/jtanori/com/actions/runs/48246666016/job/148106739089"},{"completedAt":"2026-12-09T06:48:44Z","conclusion":"success","databaseId":148106739147,"name":"Full System Verification (Static, Unit, Integration, Build)","startedAt":"2026-12-09T06:48:27Z","status":"completed","steps":[{"conclusion":"success","name":"Set up job","number":1,"status":"completed"},{"conclusion":"success","name":"Checkout Repository","number":2,"status":"completed"},{"conclusion":"success","name":"Setup Node.js 20","number":3,"status":"completed"},{"conclusion":"success","name":"Start Infrastructure Containers (Postgres 16, MinIO, Mailpit)","number":4,"status":"completed"},{"conclusion":"success","name":"Install Dependencies","number":5,"status":"completed"},{"conclusion":"success","name":"Wait for PostgreSQL Readiness","number":6,"status":"completed"},{"conclusion":"success","name":"Wait for MinIO and Mailpit Readiness","number":7,"status":"completed"},{"conclusion":"success","name":"Run Database Migrations & Seed","number":8,"status":"completed"},{"conclusion":"success","name":"Gate 1 - TypeScript Strict Mode","number":9,"status":"completed"},{"conclusion":"success","name":"Gate 2 - ESLint","number":10,"status":"completed"},{"conclusion":"success","name":"Gate 2b - Settings audit","number":11,"status":"completed"},{"conclusion":"success","name":"Gate 2c - Component catalog freshness","number":12,"status":"completed"},{"conclusion":"success","name":"Gate 2d - Design-system audit","number":13,"status":"completed"},{"conclusion":"success","name":"Gate 3 - Unit Tests & i18n Parity Guard","number":14,"status":"completed"},{"conclusion":"success","name":"Gate 4 - Live Integration Tests","number":15,"status":"completed"},{"conclusion":"success","name":"Gate 5 - Next.js Production Build","number":16,"status":"completed"},{"conclusion":"success","name":"Gate 6 - Playwright End-to-End Suite","number":17,"status":"completed"},{"conclusion":"skipped","name":"Upload Playwright report","number":18,"status":"completed"},{"conclusion":"success","name":"Gate 7 - Evidence hygiene","number":19,"status":"completed"},{"conclusion":"success","name":"Gate 6b - Themed E2E (THEME_PACKS=atelier-sample)","number":20,"status":"completed"},{"conclusion":"success","name":"Post Setup Node.js 20","number":39,"status":"completed"},{"conclusion":"success","name":"Post Checkout Repository","number":40,"status":"completed"},{"conclusion":"success","name":"Complete job","number":41,"status":"completed"}],"url":"https://github.com/jtanori/com/actions/runs/48246666016/job/148106739147"},{"completedAt":"2026-12-09T06:48:44Z","conclusion":"success","databaseId":148106739166,"name":"Migration phase","startedAt":"2026-12-09T06:48:27Z","status":"completed","steps":[{"conclusion":"success","name":"Set up job","number":1,"status":"completed"},{"conclusion":"success","name":"Checkout Repository","number":2,"status":"completed"},{"conclusion":"success","name":"Setup Node.js 20","number":3,"status":"completed"},{"conclusion":"success","name":"Install Dependencies","number":4,"status":"completed"},{"conclusion":"success","name":"Classify migrations","number":5,"status":"completed"},{"conclusion":"success","name":"Post Setup Node.js 20","number":9,"status":"completed"},{"conclusion":"success","name":"Post Checkout Repository","number":10,"status":"completed"},{"conclusion":"success","name":"Complete job","number":11,"status":"completed"}],"url":"https://github.com/jtanori/com/actions/runs/48246666016/job/148106739166"},{"completedAt":"2026-12-09T06:48:44Z","conclusion":"success","databaseId":148106739192,"name":"Dependency audit (npm, production)","startedAt":"2026-12-09T06:48:27Z","status":"completed","steps":[{"conclusion":"success","name":"Set up job","number":1,"status":"completed"},{"conclusion":"success","name":"Checkout Repository","number":2,"status":"completed"},{"conclusion":"success","name":"Setup Node.js 20","number":3,"status":"completed"},{"conclusion":"success","name":"Install Dependencies","number":4,"status":"completed"},{"conclusion":"success","name":"Collect npm audit report","number":5,"status":"completed"},{"conclusion":"success","name":"Evaluate advisories (high and above)","number":6,"status":"completed"},{"conclusion":"success","name":"Upload audit report","number":7,"status":"completed"},{"conclusion":"success","name":"Post Setup Node.js 20","number":13,"status":"completed"},{"conclusion":"success","name":"Post Checkout Repository","number":14,"status":"completed"},{"conclusion":"success","name":"Complete job","number":15,"status":"completed"}],"url":"https://github.com/jtanori/com/actions/runs/48246666016/job/148106739192"},{"completedAt":"2026-12-09T06:48:44Z","conclusion":"success","databaseId":148106739277,"name":"Schema drift","startedAt":"2026-12-09T06:48:27Z","status":"completed","steps":[{"conclusion":"success","name":"Set up job","number":1,"status":"completed"},{"conclusion":"success","name":"Checkout Repository","number":2,"status":"completed"},{"conclusion":"success","name":"Setup Node.js 20","number":3,"status":"completed"},{"conclusion":"success","name":"Install Dependencies","number":4,"status":"completed"},{"conclusion":"success","name":"Generate from schema","number":5,"status":"completed"},{"conclusion":"success","name":"Fail on tracked or untracked drift","number":6,"status":"completed"},{"conclusion":"success","name":"Post Setup Node.js 20","number":11,"status":"completed"},{"conclusion":"success","name":"Post Checkout Repository","number":12,"status":"completed"},{"conclusion":"success","name":"Complete job","number":13,"status":"completed"}],"url":"https://github.com/jtanori/com/actions/runs/48246666016/job/148106739277"}],"status":"completed"}
```

## Appended 2026-12-09T07:07:20.111Z

- **command**: `gh pr checks 166`
- **exit**: 0

```text
CodeRabbit	pass	12m2s	https://app.coderabbit.ai/change-stack/jtanori/com/pull/166?scope=ghh_OusAJGA4HG8ljoOV0wJvVx8NmnZIjc2DdjmxOu0xZWA
Dependency audit (npm, production)	pass	22s	https://github.com/jtanori/com/actions/runs/48246666016/job/148106739192
Full System Verification (Static, Unit, Integration, Build)	pass	7m40s	https://github.com/jtanori/com/actions/runs/48246666016/job/148106739147
GitGuardian Security Checks	pass	2s	https://dashboard.gitguardian.com
Issue linkage (PR only)	pass	9s	https://github.com/jtanori/com/actions/runs/48246666016/job/148106738767
Migration phase	pass	26s	https://github.com/jtanori/com/actions/runs/48246666016/job/148106739166
Migration rehearsal	pass	33s	https://github.com/jtanori/com/actions/runs/48246666016/job/148106739074
Schema drift	pass	17s	https://github.com/jtanori/com/actions/runs/48246666016/job/148106739277
Secret scan (gitleaks)	pass	14s	https://github.com/jtanori/com/actions/runs/48246666016/job/148106739089
Vercel	pass	0	https://vercel.com/jaime-tanoris-projects/commerce-starter/HRqfohvquh7WV9BaGmmEc6NWbj2j
Vercel Preview Comments	pass	0	https://vercel.com/github
```


## Scope split verification attempt — 2026-12-09 (current branch off 84e4107)

The prior CI and local results above predate this change and do not verify it. Full helpdesk deferred to #175; #54 remains open. Real Resend smoke remains **BLOCKED**: no production key. Integration and E2E evidence below is **not green**; no PostgreSQL/Mailpit stack or production build is configured in this checkout. `X-Forwarded-For` must be sanitized by the ingress (see EMAIL-PROVIDERS).

### `npm run test:unit (initial, before extraction)`

exit 1; contact page exceeded the 250-line ceiling; corrected by extracting recovery controls

```text
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/unit/surfaces/palette-gate.test.ts > AC-07 — no admin page over 250 lines without extraction > keeps every owned admin/account page under the ceiling
AssertionError: extract a surface/organism instead of growing the file:
src/app/[locale]/admin/contact/page.tsx: 267 lines: expected [ { …(2) } ] to deeply equal []

- Expected
+ Received

- []
+ [
+   {
+     "file": "src/app/[locale]/admin/contact/page.tsx",
+     "lines": 267,
+   },
+ ]

 ❯ tests/unit/surfaces/palette-gate.test.ts:122:7
    120|         .map((entry) => `${entry.file}: ${entry.lines} lines`)
    121|         .join("\n")}`,
    122|     ).toEqual([]);
       |       ^
    123|   });
    124| });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 123 passed (124)
      Tests  1 failed | 1517 passed (1518)
   Start at  17:48:59
   Duration  7.41s (transform 2.17s, setup 144ms, collect 4.36s, tests 1.67s, environment 3ms, prepare 204ms)

```

### `npm run test:unit (after extraction)`

exit 0

```text
 ✓ tests/unit/postgres-js-url.test.ts (3 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/privacy-retention-policy.test.ts (2 tests) 1ms
 ✓ tests/unit/storage.test.ts (1 test) 2ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms

 Test Files  124 passed (124)
      Tests  1518 passed (1518)
   Start at  17:49:40
   Duration  8.01s (transform 2.42s, setup 152ms, collect 3.94s, tests 2.60s, environment 4ms, prepare 220ms)

```

### `npm run typecheck`

exit 0

```text

> commerce-starter@0.1.0 typecheck
> tsc --noEmit

```

### `npm run lint`

exit 0 (before final test-only additions)

```text

> commerce-starter@0.1.0 lint
> bash scripts/lint.sh

```

### `npx vitest run tests/integration/newsletter-lifecycle.test.ts tests/integration/contact-inbox.test.ts tests/integration/contact-rate-limit.test.ts tests/integration/email.test.ts`

timed out after 180s; interrupted: database queries failed and Mailpit unavailable; no valid integration result

```text
   × Integration: unsubscribe flow (ISS-127 AC-06) > reports not_found for an address that was never subscribed, as a success 206ms
     → expected 'error' to be 'not_found' // Object.is equality
   × Integration: unsubscribe flow (ISS-127 AC-06) > rejects a tampered or expired token without touching any row 2063ms
     → Failed query: select "id", "email", "source", "status", "consent_version", "subscribed_at", "unsubscribed_at", "created_at", "updated_at" from "newsletter_subscribers" where "newsletter_subscribers"."email" = $1
params: tamper-1796838324470-s73mfk@lifecycle-1796838324470-s73mfk.test
   × Integration: welcome email (ISS-127 AC-06/AC-08) > renders a visible, working unsubscribe link and sends no List-Unsubscribe header 4740ms
     → expected 'failed' to be 'sent' // Object.is equality
   × Integration: welcome email (ISS-127 AC-06/AC-08) > renders Spanish copy for es-MX, with the locale in the link 6711ms
     → expected 'failed' to be 'sent' // Object.is equality
   ✓ Integration: welcome email (ISS-127 AC-06/AC-08) > refuses to build a link when the deployment cannot sign one (production fail-closed) 1ms
   × Integration: admin list and export read the lifecycle (ISS-127 AC-07) > lists both statuses with timestamps and consent versions 6597ms
     → Failed query: select "id", "email", "source", "status", "consent_version", "subscribed_at", "unsubscribed_at", "created_at", "updated_at" from "newsletter_subscribers" where ("newsletter_subscribers"."status" = $1 and lower("newsletter_subscribers"."email") like $2) order by "newsletter_subscribers"."created_at" desc, "newsletter_subscribers"."id" desc limit $3
params: subscribed,%1796838324470-s73mfk%,500
   × Integration: admin list and export read the lifecycle (ISS-127 AC-07) > exports the same rows the list shows, in the seven-column audit shape 8570ms
     → Failed query: select "id", "email", "source", "status", "consent_version", "subscribed_at", "unsubscribed_at", "created_at", "updated_at" from "newsletter_subscribers" where ("newsletter_subscribers"."status" = $1 and lower("newsletter_subscribers"."email") like $2) order by "newsletter_subscribers"."created_at" desc, "newsletter_subscribers"."id" desc
params: subscribed,%export-1796838324470-s73mfk@lifecycle-1796838324470-s73mfk.test%
   × Integration: admin list and export read the lifecycle (ISS-127 AC-07) > excludes spam-shaped rows from the CSV when filtering by status 6063ms
     → Failed query: select "id", "email", "source", "status", "consent_version", "subscribed_at", "unsubscribed_at", "created_at", "updated_at" from "newsletter_subscribers" where ("newsletter_subscribers"."status" = $1 and lower("newsletter_subscribers"."email") like $2) order by "newsletter_subscribers"."created_at" desc, "newsletter_subscribers"."id" desc
params: unsubscribed,%1796838324470-s73mfk%
   × Integration: admin list and export read the lifecycle (ISS-127 AC-07) > counts per status for the filter bar 4ms
     → Failed query: select "status", count(*)::int from "newsletter_subscribers" group by "newsletter_subscribers"."status"
params:
   × Integration: the limiter applies to the newsletter too (ISS-127 AC-12) > rate limits repeated signups sharing a fingerprint 20009ms
     → Test timed out in 20000ms.
If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".
 ❯ tests/integration/contact-inbox.test.ts (8 tests | 8 failed) 44776ms
   × Integration: contact inbox persistence (ISS-167) > persists the message first and records a failed notification without losing it 3812ms
     → Failed query: delete from "rate_limit_buckets" where "rate_limit_buckets"."key" like $1
params: contact:%
   × Integration: contact inbox persistence (ISS-167) > retries a persisted failed notification and audits the outcome 5014ms
     → Failed query: delete from "rate_limit_buckets" where "rate_limit_buckets"."key" like $1
params: contact:%
   × Integration: contact inbox persistence (ISS-167) > rejects an invalid submission before writing anything 6559ms
     → Failed query: delete from "rate_limit_buckets" where "rate_limit_buckets"."key" like $1
params: contact:%
   × Integration: contact inbox persistence (ISS-167) > drops honeypot submissions without writing a row 496ms
     → Failed query: delete from "rate_limit_buckets" where "rate_limit_buckets"."key" like $1
params: contact:%
   × Integration: contact inbox persistence (ISS-167) > rate limits a flood so spam cannot reach the admin list 7132ms
     → Failed query: delete from "rate_limit_buckets" where "rate_limit_buckets"."key" like $1
params: contact:%
   × Integration: contact inbox persistence (ISS-167) > keeps spam out of the default list and counts it separately 11431ms
     → Failed query: delete from "rate_limit_buckets" where "rate_limit_buckets"."key" like $1
params: contact:%
   × Integration: contact inbox persistence (ISS-167) > enforces the state machine, writes an audit row, and refuses illegal jumps 557ms
     → Failed query: delete from "rate_limit_buckets" where "rate_limit_buckets"."key" like $1
params: contact:%
   × Integration: contact inbox persistence (ISS-167) > is reachable through the server action and reports the real outcome (not always success) 5809ms
     → Failed query: delete from "rate_limit_buckets" where "rate_limit_buckets"."key" like $1
params: contact:%
```

### `npx playwright test tests/e2e/contact-admin.spec.ts tests/e2e/newsletter-unsubscribe.spec.ts`

exit 1: production build absent; browser tests did not start

```text
[WebServer] Error: Could not find a production build in the '.next' directory. Try building your app with 'next build' before starting the production server. https://nextjs.org/docs/messages/production-start-no-build-id
[WebServer]     at setupFsCheck (/home/user/com/node_modules/next/dist/server/lib/router-utils/filesystem.js:264:19)
[WebServer]     at async initialize (/home/user/com/node_modules/next/dist/server/lib/router-server.js:152:23)
[WebServer]     at async Server.<anonymous> (/home/user/com/node_modules/next/dist/server/lib/start-server.js:436:36)
Error: Process from config.webServer was not able to start. Exit code: 1

```

### `RELEASE_AUDIT_SKIP_VERIFY=1 bash scripts/release-audit.sh`

exit 1: production environment and database absent

```text
== Release audit: Environment contract ==
[FAIL] database-url (block): DATABASE_URL is missing
[FAIL] database-verified-tls (block): Both database URLs must use hostname TLS with sslmode=verify-full and sslrootcert=system; insecure overrides are not allowed
[FAIL] database-role-separation (block): Distinct explicitly configured runtime and migration database usernames are required
[FAIL] database-direct-endpoint (block): A direct, non-pooled migration endpoint is required
[FAIL] public-app-url (block): NEXT_PUBLIC_APP_URL (or APP_URL) is missing
[SKIP] stripe-webhook-secret (block): Stripe is not enabled (STRIPE_SECRET_KEY unset)
[SKIP] conekta-webhook-secret (block): Conekta is not enabled (CONEKTA_PRIVATE_KEY unset)
[FAIL] cron-secret (block): CRON_SECRET is missing
[PASS] maintenance-mode (warn): MAINTENANCE_MODE is off (default)
[FAIL] s3-credentials (block): S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY are missing
[FAIL] email-transport (block): EMAIL_PROVIDER unset and RESEND_API_KEY empty: production has no way to deliver email
[FAIL] email-from (block): EMAIL_FROM is required in production
[FAIL] contact-email (block): CONTACT_EMAIL is required in production: contact-form notifications and the acknowledgement's Reply-To have no destination without it
[FAIL] unsubscribe-secret (block): UNSUBSCRIBE_SECRET is required in production: without it no signed unsubscribe link can be issued (ISS-127 AC-06)
[WARN] llm-config (warn): LLM_API_KEY is unset; AI deliverables fall back to deterministic output
[WARN] analytics (warn): No analytics/monitoring key is configured (optional)
Environment contract: FAILED
== Release audit: Security smoke ==
[PASS] log-hygiene (block): No console output references secrets
[PASS] openai-boundary (block): OPENAI_* env access stays in llm-config.ts
[PASS] committed-credentials (block): No credential files are tracked
[PASS] localhost-config (block): No localhost service URLs in src/config
Security smoke: passed
== Release audit: Migration safety ==
[PASS] migration-journal (block): 17 journal entries match their SQL + snapshot files
[PASS] migration-phase (block): Every non-legacy migration declares expand or contract
[PASS] migration-destructive-ops (block): No unphased destructive/blocking statements
[FAIL] migration-applied (block): DATABASE_URL_UNPOOLED (or DATABASE_URL) is required to verify applied migrations
Migration safety: FAILED
== Release audit: Verification debt ==
[PASS] verification-debt (block): No open verification-debt rows
Verification debt: passed
== Release audit: Legal compliance ==
[FAIL] legal-database-url (block): Explicit direct database URL required (DATABASE_URL_UNPOOLED preferred)
Legal compliance: FAILED
Release audit FAILED; see reports/release-audit.md
```

### `npx tsx scripts/sync-issue-plans.ts ISS-127 --dry-run`

exit 1: script does not exist in this checkout; direct GitHub issue update also failed with HTTP 403 (Resource not accessible by integration); issue #54 remains unamended on GitHub

```text
    at #cachedDefaultResolve (node:internal/modules/esm/loader:747:20)
    at #resolveAndMaybeBlockOnLoaderThread (node:internal/modules/esm/loader:783:38)
    at nextStep (node:internal/modules/customization_hooks:189:26)
    at resolveBaseSync (file:///home/user/com/node_modules/tsx/dist/register-nyXW-TH3.mjs:2:11092)
    at resolveDirectorySync (file:///home/user/com/node_modules/tsx/dist/register-nyXW-TH3.mjs:2:12398)
    at resolveTsPathsSync (file:///home/user/com/node_modules/tsx/dist/register-nyXW-TH3.mjs:2:13605)
    at resolve (file:///home/user/com/node_modules/tsx/dist/register-nyXW-TH3.mjs:2:16832) {
  code: 'ERR_MODULE_NOT_FOUND',
  url: 'file:///home/user/com/scripts/sync-issue-plans.ts'
}

Node.js v22.22.3
```


### GitHub tracker update

`gh issue create` succeeded: https://github.com/jtanori/com/issues/175. Both `gh issue edit 54 --body-file ...` and a REST PATCH failed with `Resource not accessible by integration` (HTTP 403); commenting on #54 failed as well. The spec on this branch is amended, but #54 itself is **not** yet synced. Do not close it until its body is amended and remaining evidence is green.

### Additional verification after fixes

- `bash scripts/verify.sh` first stopped at the design-system gate due to a new raw-input finding. The inputs were replaced with `NativeHiddenInput`; `npm run audit:design-system -- --error` then passed (0 new errors, 1 existing warning).
- The second `bash scripts/verify.sh` attempt timed out after 120 seconds during integration tests, which reported database query failures. It is not a pass. Typecheck, lint, catalog, design-system and unit gates had run before integration; full verification requires a configured stack.
- Final `npm run test:unit`: 124 files, 1518 tests passed. Final `npm run typecheck`: passed.

## Sandbox toolchain verification — 2026-12-09

Using `docs/guides/SANDBOX-TOOLCHAINS.md`: disposable PostgreSQL **16.16** from `@embedded-postgres/linux-x64@16.16.0-beta.19`, UTF-8, loopback port 5433; all 17 migrations and the application/demo/legal seeds applied. Two databases (`iss127_test` and `commerce`) were created in this disposable cluster; the latter matches the full suite's DB-name assertion. Mailpit HTTP and S3 are the documented local **stubs**, not real Mailpit/MinIO; Chromium 158.0.8127.0 is the npm fallback. Production build uses CI-style test-only fixtures and the Mailpit production override. No real production services or provider secrets were used.

The initial focused integration run had two failures: an invalid ESM spy in the action test (fixed by mocking request headers), and Reply-To absent from the Mailpit stub. The first full integration run also found missing mocks for newly rendered actions and newsletter tests without request headers; those harnesses were fixed. Its DB-name failure was due to the disposable database name, corrected by creating the expected local database.

- Focused integration (`newsletter-lifecycle`, `contact-inbox`, `contact-rate-limit`): **34 passed** on PostgreSQL 16.16 and the email stub, including forced notification failure then successful retry.
- Full integration (`npm run test:integration`): **360 passed, 1 failed**. `tests/integration/email.test.ts` failed its ReplyTo assertion because the stub drops the field. This is not a real Mailpit run and does not satisfy AC-02.
- `npm run build`: passed with sandbox test fixtures.
- `LD_LIBRARY_PATH=/tmp/iss127-libs/lib npx playwright test --config=playwright.local.config.ts tests/e2e/contact-admin.spec.ts tests/e2e/newsletter-unsubscribe.spec.ts`: **7 passed**, using the production build and stubs. Confirmed-delete was exercised; retry UI was conditional and not exercised on this successful-email run.
- `npm run typecheck`, `npm run lint`: passed; `npm run test:unit`: **1518 passed**.
- `RELEASE_AUDIT_SKIP_VERIFY=1 bash scripts/release-audit.sh` with sandbox fixtures: **exit 1**, correctly rejecting localhost database/app URL and missing production TLS/role separation; migration checks passed. Legal seed is placeholder data, not live legal compliance evidence.
- Real Mailpit Reply-To, real Resend smoke, production release audit and GitHub issue #54 body sync remain outstanding. The stub and Chromium fallback are not CI-parity evidence.

```text
- Expected:
"reply-to@example.test"

+ Received:
undefined

 ❯ tests/integration/email.test.ts:32:41
     30|     expect(received.To[0].Address).toBe(testRecipient);
     31|     const full = await getMailpitMessage(received.ID);
     32|     expect(full?.ReplyTo?.[0]?.Address).toBe("reply-to@example.test");
       |                                         ^
     33|   });
     34| });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 62 passed (63)
      Tests  1 failed | 360 passed (361)
   Start at  18:00:09
   Duration  26.45s (transform 2.04s, setup 87ms, collect 3.72s, tests 21.84s, environment 2ms, prepare 232ms)

```

```text
Running 7 tests using 1 worker

  ✓  1 [chromium] › tests/e2e/contact-admin.spec.ts:24:3 › Contact inbox (ISS-167) › submitting the contact form persists the enquiry and it reaches the admin inbox (2.5s)
  ✓  2 [chromium] › tests/e2e/contact-admin.spec.ts:81:3 › Contact inbox (ISS-167) › honeypot submissions are dropped silently and never stored (1.4s)
  ✓  3 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:29:3 › Newsletter unsubscribe (ISS-127) › GET shows a masked confirmation without mutating; POST is idempotent (1.1s)
  ✓  4 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:80:3 › Newsletter unsubscribe (ISS-127) › reports an address that was never subscribed as nothing to do (435ms)
  ✓  5 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:91:3 › Newsletter unsubscribe (ISS-127) › rejects a tampered token with its own explanation (254ms)
  ✓  6 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:103:3 › Newsletter unsubscribe (ISS-127) › explains an expired link instead of failing silently (262ms)
  ✓  7 [chromium] › tests/e2e/newsletter-unsubscribe.spec.ts:119:3 › Newsletter unsubscribe (ISS-127) › is not indexable (64ms)

  7 passed (6.8s)
```

## CI verification of bf4a2f1 — 2026-12-09

[CI run 48369759494](https://github.com/jtanori/com/actions/runs/48369759494) passed typecheck, lint, settings/catalog/design audits, unit tests, **live integration with real PostgreSQL 16, MinIO and Mailpit**, production build, and Playwright E2E. This includes the real-Mailpit Reply-To integration assertion. The run then failed Gate 7 because this evidence file contained ANSI escape sequences; those sequences have been removed. Gate 6b did not run. The amended commit must pass CI before merge. A real Resend smoke remains BLOCKED without a key.

## CodeRabbit follow-up — 2026-12-09

- Production email environment entries now include GitHub `PROD_*` copies; mapping is covered by a manifest unit test.
- Retry and delete forms show pending state. The Mailpit HTTP stub now retains Reply-To; a stub pass remains distinct from real Mailpit evidence.
- Contact retry takes a row lock, serializing overlapping retries and delete; deletion and audit insert share one transaction. Deletion rejects initial notification/acknowledgment while pending. Integration tests cover concurrent retry, pending-delete rejection and audit-insert rollback.
- The IP bucket is consumed before the email bucket; a test checks that an already-limited IP cannot consume a victim email bucket. This does **not** prevent a distributed actor from exhausting an unauthenticated email's bucket.
- Focused PostgreSQL 16/stub integration plus manifest unit tests: 63 passed; all unit tests: 1519 passed. Typecheck, lint, design-system audit and evidence hygiene passed.
- **Unresolved delivery guarantee:** a provider can accept mail before a database commit fails or the process crashes. A later retry can duplicate a notification. A database row lock does not make provider delivery atomic; provider idempotency and durable uncertain-outcome reconciliation remain needed. Interrupted initial sends can leave a pending row requiring operational reconciliation. Do not claim exactly-once delivery.

## Subsequent review follow-up — 2026-12-09

- Preflight now retains the Mailpit exception warning in its checks; a unit test covers warning and ordinary pass cases.
- A legacy pre-consent row with the migration-default pending acknowledgment can be deleted when its notification is terminal; an integration test covers that shape. Active new submissions remain guarded. Admin copy now advises escalation for persistent pending state.
- PostgreSQL 16 / email-stub focused tests: 52 passed. These changes do not provide a durable delivery claim, a crash reconciliation procedure, or remote Vercel/GitHub configuration parity verification. The review remains actionable and the PR must not merge until those are addressed.

## Delivery claim work in progress — 2026-12-09

Not release evidence: PR #177 is not ready to merge. Local uncommitted migration
0018 was applied only to verified disposable PostgreSQL 16 `iss127_test` on
127.0.0.1:5433. The HTTP capture service was the sandbox stub, not real Mailpit.
`VERCEL=1 npx vitest run tests/integration/contact-inbox.test.ts` passed 14/14,
including blocked provider and fenced late-finalization behavior using the
single-connection runtime pool. `npx vitest run tests/unit/push-env.test.ts
tests/unit/deploy-preflight.test.ts` passed 41/41; the storefront surface suite
passed 34/34; typecheck passed. An earlier broad integration invocation failed
10 tests: two delivery expectations were subsequently updated, the surface line
budget was subsequently fixed, and remaining failures included absent S3 service
and the intentionally different disposable DB name. No full suite rerun is
claimed. Reconciliation CLI remains disabled and rollout, release parity gate,
full verification, and real Resend smoke remain outstanding.

Subsequently `npm run test:unit` passed 124 files / 1,522 tests; `npm run
lint`, `npm run typecheck`, and `git diff --check` passed. The pending/unknown
inbox label was added for both locales and the page line-budget test passed.
These results still do not enable the reconciliation command or establish
production environment parity.

## Takeover verification — 2026-12-09 (real local stack)

Disposable database `commerce_iss127_test` on the local Docker PostgreSQL 16
(port 5433), real Mailpit on 8026, real MinIO on 9002. Migrations were applied
from an empty database through the generated expand migration
`0019_contact_delivery_claim` (renumbered after main's
`0018_rls_role_and_helpers`); `drizzle-kit generate` reported no drift.

- `npx vitest run tests/integration/contact-inbox.test.ts`: **16 passed**,
  including post-send finalization failure → `uncertain` with the claim
  retained, legacy pre-consent acknowledgment reconciliation, and the fenced
  late retry.
- `npx vitest run tests/integration/email.test.ts`: **1 passed** against real
  Mailpit, including the `Reply-To` header.
- `tests/integration/newsletter-lifecycle.test.ts` and
  `tests/integration/newsletter.test.ts`: **24 passed**.
- `tests/integration/storage.test.ts`: **1 passed** against real MinIO
  (upload, head, download, signed URL, delete).
- `tests/unit/push-env.test.ts`: **37 passed**; `release-audit-checks.test.ts`:
  **32 passed**; focused units including `deploy-preflight`,
  `contact-newsletter-actions`, `email-provider`, and `unsubscribe-token`:
  **117 passed**.
- `npm run typecheck` and `npm run lint`: passed.

Real Resend smoke remains **BLOCKED by production configuration**, not by key
access:

- `GET https://api.resend.com/domains` returned HTTP 200; the key is valid.
  Verified domains: `bune.mx`, `dharmakadabra.com`, `thanatos.mx`.
- `EMAIL_FROM` is on `bretu.dev`, which is not in that verified list, so the
  provider would reject the sender.
- `/Users/dev/Projects/com/.env.production` has no `CONTACT_EMAIL` or
  `UNSUBSCRIBE_SECRET`; the production contract blocks both.
- No message was sent and no secret value was printed.

The reconciliation CLI was exercised end-to-end against the disposable
database through the npm script: a legacy pending row was reconciled to
`notification_status=failed` with the acknowledgment left `pending`, and one
`contact.message.delivery_reconciled` audit row was written. The script sets
`NODE_OPTIONS=--conditions=react-server` so the `server-only` marker imported
by the contact service resolves to its empty shim under `tsx`.

Still outstanding: E2E, production build, N-1/migration rehearsal, the
production release audit, GitHub Action results on the new head, and the #54
tracker update.

The first CI run on `e30ec96` failed Gate 3: the contact page reached the
250-line admin ceiling after the legacy-label condition was added. The delivery
labels now live in `contact-delivery-status.tsx`; the page is 245 lines and
`tests/unit/surfaces/palette-gate.test.ts` passes. A later CI run
(48402500152) passed every GitHub Actions gate on `18a043b`; Vercel remains
rate-limited by Vercel ("retry in 24 hours").

## CodeRabbit second review — 2026-12-09

- Reconciliation resolves one delivery at a time. `unchanged` leaves that
  delivery's claim and attempt timestamp in place, and the other delivery can be
  resolved independently. An integration test leaves the acknowledgment claim
  fenced and proves deletion remains blocked.
- The CLI parser rejects a missing or malformed attempt-id flag before any
  database access, refuses a localhost `DATABASE_URL` without `--allow-local`,
  and keeps the npm script's `react-server` condition (8 unit tests).
- Rollback now blocks while any retained delivery claim exists;
  `deliveryClaimRollbackProblem` is unit-tested and the release rollback step
  receives `DATABASE_URL_UNPOOLED`.
- Synced `OPERATIONS.md` (terminal failure vs uncertain claim, read-only attempt
  lookup, production DB selection), `PAGES_SPEC.md`, `ADMIN_SPEC.md`,
  `.env.example`, `README.md`, and `scripts/doctor.sh` (apply-time guard vs
  `env:check`).
- Affected unit suites: 85 passed; typecheck, lint, and the palette gate pass.
  Contact integration: 17 passed on the disposable PostgreSQL/Mailpit stack.

The final head still requires a green CI run and a fresh substantive review.

## CodeRabbit third review — 2026-12-09

- Retry now refuses while *either* claim is retained, and the inbox hides Retry
  when an acknowledgment claim remains. The one-at-a-time integration test
  asserts the refusal.
- Claim creation takes a shared advisory lock; rollback takes the same key
  exclusively across the claim check and the Vercel promotion, so no new claim
  can start during the handoff. Both manual rollback steps and the auto step
  receive `DATABASE_URL_UNPOOLED`.
- Retention excludes expired contact rows with a retained notification or
  acknowledgment claim. The retention integration test seeds a claimed expired
  row and proves it survives enforcement while the unheld expired row is
  deleted.
- OPERATIONS uses Node's `--env-file` loader for production reconciliation and
  verification, preserving unquoted ampersands. Verified with a test file
  containing `a&b=c`.
- Contact + retention integration: **21 passed**; affected units: **19 passed**;
  typecheck, lint, and the palette gate pass.

This round still needs a green CI run and a fresh review.

## CodeRabbit fourth review — 2026-12-09

- Retention now excludes claimed rows **before** the batch limit and rechecks
  both attempt columns in the DELETE predicate, closing the retry-commits-after-
  SELECT window; claimed expired rows are still reported in `due`/`skipped`.
- `scripts/deploy/vercel.ts --rollback` is disabled; the guarded
  `scripts/deploy/rollback.ts` is the only promotion path.
- A real rollback sets a persistent `contact.deliveryFreeze` in the stored
  settings before promotion. Frozen submissions are stored as pending/unknown
  with no claims and no acknowledgment, Retry is refused, and the freeze is
  cleared only when a failed promotion leaves the current build serving. An
  integration test covers the stored-without-claims shape and the retry refusal.
- Contact integration: **18 passed**; retention integration: **4 passed**;
  affected units: **23 passed**; typecheck and lint pass.

This round still needs a green CI run and a fresh review.

## CodeRabbit fifth review — 2026-12-09

- Rate-limit keys hash the full normalized email before deriving the stored key,
  so long addresses cannot collide after truncation.
- Reconciliation compares UUID attempt IDs case-insensitively.
- Rollback prefers `DATABASE_URL_UNPOOLED`, `DIRECT_DATABASE_URL`, and
  `POSTGRES_URL_NON_POOLING` (failing on a pooled-only URL), records unknown
  promotion outcomes, keeps the freeze on a timeout/5xx, and restores the
  previous freeze value after a definite 4xx rejection.
- The release workflow rejects candidates that predate the claim fence and the
  public-launch guard before creating a production deployment.
- Deletion integration fixtures now insert rows directly, so they no longer
  depend on live Mailpit delivery.
- Confirmed pre-send rejections use `EmailDeliveryError`; the initial send and
  manual retry clear only the matching claim, record a terminal failure, and the
  retry writes `contact.message.notification_retry_failed`. Unknown outcomes keep
  the claim.
- Contact integration: **19 passed**; retention: **4 passed**; units: **73
  passed**; typecheck and lint pass.

This round still needs a green CI run and a fresh review.

## CodeRabbit sixth review — 2026-12-09

- Confirmed pre-send acknowledgment rejections now mark the acknowledgment
  failed and clear only the matching attempt; ambiguous outcomes stay pending.
- Resend error classification survives a body-read failure: the status still
  decides 4xx/5xx, and the read error is preserved as the cause.
- Rollback records `rollback.status = "unknown"`, the target, and a freeze
  generation **before** sending the promotion request, so a hard interruption
  leaves durable evidence.
- The thaw is a generation-guarded CLI (`npm run thaw:contact-delivery --
  --generation <g>`); it takes the same exclusive advisory lock and refuses when
  a newer rollback changed the generation.
- The freeze writes now use `jsonb_build_object` instead of double-encoded
  JSON strings, so the settings row stays an object (the earlier form could
  turn it into an array).
- Verified the thaw end to end against the disposable database: a stale
  generation is refused, the matching generation clears, and the row remains
  `object|false|null`.
- Contact integration: **19 passed**; affected units: **84 passed**; typecheck,
  lint, and the palette gate pass.

This round still needs a green CI run and a fresh review.

## CodeRabbit seventh review — 2026-12-09

- The durable freeze record now stores generation, target deployment, and status
  (`unknown` / `promoted`) in addition to the boolean. A repeat rollback refuses
  while a previous outcome is `unknown`; the operator must verify the live
  deployment and thaw first.
- The thaw prints the stored target/status, takes the same exclusive lock, and
  clears all freeze fields only for the matching generation.
- Rollback cleanup restores the prior freeze only when the current generation
  still matches this rollback; a failed restore is reported separately with the
  remaining generation in `rollback.freezeRestored` / `frozenGeneration`.
- `directDatabaseUrl` validates the selected URL itself, so a pooled URL from a
  "direct" alias is rejected.
- The documented thaw command loads `.env.production` with Node's env-file
  loader; verified against the disposable database (stale generation refused,
  matching generation clears, row returns `object|false|null|null|null`).
- Affected units: **26 passed** in the new/updated suites; contact integration:
  **19 passed**; typecheck and lint pass.

This round still needs a green CI run and a fresh review.

## CodeRabbit eighth review — 2026-12-09

- Rollback now proves its direct connection reaches the same database as the
  serving `DATABASE_URL` by comparing the database OID and name across both
  connections before taking the lock or writing the freeze. Both rollback
  workflows pass the runtime and direct URLs.
- The pre-0019 compatibility path keeps the freeze state it already read, so a
  repeat-rollback guard still sees an inherited unknown freeze even when the
  claim columns are absent.
- OPERATIONS documents how to recover the generation/target/status from
  `app_settings` after a runner interruption and requires the Vercel
  `rollbackInfo=true` check with a terminal `jobStatus` and matching live
  deployment before thawing an `unknown` freeze.
- Affected units: **30 passed** (including the identity and URL-selection
  tests); contact integration: **19 passed**; typecheck and lint pass.

This round still needs a green CI run and a fresh review.

## CodeRabbit ninth review — 2026-12-09

- The fence now writes a nonce witness through the direct connection and reads
  it through the serving `DATABASE_URL`, so isolated clones/branches with the
  same database name and OID cannot pass as the same store.
- An `unknown` freeze can be recovered without a Vercel rollback record only
  with `--confirm-no-promotion`, after the operator verifies the claim-aware
  build is still live and the target is not.
- The runbook uses Vercel's actual fields: `lastAliasRequest.type ===
  "rollback"`, `lastAliasRequest.toDeploymentId === <target>`, a terminal
  `jobStatus`, and a live deployment match; pending/unreadable means wait.
- Affected units: **31 passed**; contact integration: **19 passed**; typecheck
  and lint pass.

This round still needs a green CI run and a fresh review.

## CodeRabbit tenth review — 2026-12-09

- A terminal `jobStatus = failed` with the claim-aware deployment still live is
  treated as a verified non-promotion and thawed with `--confirm-no-promotion`.
- A verified promotion followed by a restored claim-aware build is thawed with
  `--confirm-promoted-restored`; the unknown status no longer blocks a
  legitimate forward-fix.
- The runbook lists both attestations and keeps pending/unreadable outcomes
  frozen.
- Affected units: **31 passed**; contact integration: **19 passed**; typecheck
  and lint pass.

This round still needs a green CI run and a fresh review.
