# command: grep -l 'DESIGN-SYSTEM_SPEC' docs/prompts/*.md && grep -l 'COMPONENT-CATALOG' docs/prompts/*.md && grep -rn 'four audits' docs/planning/AUDIT-PROCEDURE.md; echo exit=$? && grep -rn 'all ten.*implement\|10/10.*screen' docs README.md; echo exit=$?
# revision: 6af03b5 (+20 dirty)
# runner: sandbox
# date: 2026-12-08T02:15:11.375Z
# exit: 0

# ISS-206 — LOCAL-EVIDENCE

Capture the least flattering result: failures, skips and infrastructure
errors stay in.

### Command 1

- **command**: `grep -l 'DESIGN-SYSTEM_SPEC' docs/prompts/*.md`
- **date**: 2026-12-08T02:15:11.375Z
- **exit**: 0

```text
docs/prompts/COMPONENT_BUILD_PROMPT.md
docs/prompts/DESIGN_SYSTEM_AUDIT_PROMPT.md
docs/prompts/STEP_1_GENERATE_COMMERCE_SCREENS_PROMPT.md
docs/prompts/STEP_2_INTEGRATE_WITH_COMMERCE_STARTER_PROMPT.md
docs/prompts/THEME_EXTRACTION_PROMPT.md
docs/prompts/THEME_IMPORT_PROMPT.md
```

### Command 2

- **command**: `grep -l 'COMPONENT-CATALOG' docs/prompts/*.md`
- **date**: 2026-12-08T02:15:11.389Z
- **exit**: 0

```text
docs/prompts/COMPONENT_BUILD_PROMPT.md
docs/prompts/DESIGN_SYSTEM_AUDIT_PROMPT.md
docs/prompts/STEP_1_GENERATE_COMMERCE_SCREENS_PROMPT.md
docs/prompts/STEP_2_INTEGRATE_WITH_COMMERCE_STARTER_PROMPT.md
docs/prompts/THEME_EXTRACTION_PROMPT.md
docs/prompts/THEME_IMPORT_PROMPT.md
```

### Command 3

- **command**: `grep -rn 'four audits' docs/planning/AUDIT-PROCEDURE.md; echo exit=$?`
- **date**: 2026-12-08T02:15:11.394Z
- **exit**: 0

```text
exit=1
```

### Command 4

- **command**: `grep -rn 'all ten.*implement\|10/10.*screen' docs README.md; echo exit=$?`
- **date**: 2026-12-08T02:15:11.402Z
- **exit**: 0

```text
docs/planning/DESIGN-SYSTEM-AUDIT.md:718:| `README.md` | "all ten storefront screens plus portal surfaces", "2-Step" only, WCAG claim | Per-layer counts that are true (14 slots, 10 contracts, 2 pack implementations), explicit ISS-204/205/207 status block, non-conformance statement, six prompts + catalog/guide/audit indexed |
docs/planning/DESIGN-SYSTEM-AUDIT.md:727:`grep -rn "all ten.*implement\|10/10.*screen" docs README.md` hits only the ISS-206 spec that defines
docs/planning/issues/ISS-206-theming-prompts-and-docs-rewrite.md:60:grep -rn "all ten.*implement\|10/10.*screen" docs README.md
exit=0
```

## Appended 2026-12-08T02:15:29.526Z

- **command**: `grep -rn 'all ten.*implement\|10/10.*screen' docs README.md; echo exit=$?`
- **exit**: 0

```text
docs/planning/issues/ISS-206-theming-prompts-and-docs-rewrite.md:60:grep -rn "all ten.*implement\|10/10.*screen" docs README.md
exit=0
```

## Appended 2026-12-08T02:15:29.526Z

- **command**: `npm run catalog:check`
- **exit**: 0

```text

> commerce-starter@0.1.0 catalog:check
> tsx scripts/generate-component-catalog.ts --check

[catalog] OK
```

## Appended 2026-12-08T02:15:29.526Z

- **command**: `npm run theme:check`
- **exit**: 0

```text

> commerce-starter@0.1.0 theme:check
> tsx scripts/generate-theme-css.ts --check

Theme CSS is current (75439 bytes; 8106 bytes gzip).
```

## Appended 2026-12-08T02:15:29.526Z

- **command**: `npx tsc --noEmit`
- **exit**: 0

```text

```

## Appended 2026-12-08T02:15:29.526Z

- **command**: `npm run lint`
- **exit**: 0

```text

> commerce-starter@0.1.0 lint
> next lint

✔ No ESLint warnings or errors
```

## Appended 2026-12-08T02:15:37.643Z

- **command**: `npx vitest run tests/unit`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/email.test.ts (6 tests) 426ms
   ✓ Email sender resolution (ISS-182) > passes the sender resolved from settings through to the transport  383ms
 ✓ tests/unit/design-tokens.test.ts (276 tests) 188ms
 ✓ tests/unit/surfaces/admin-contract.test.tsx (65 tests) 63ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 55ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 26ms
 ✓ tests/unit/i18n.test.ts (4 tests) 24ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 20ms
 ✓ tests/unit/surfaces/palette-gate.test.ts (18 tests) 17ms
 ✓ tests/unit/storefront-slot-usage.test.ts (14 tests) 16ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 12ms
 ✓ tests/unit/components/form-controls.test.tsx (50 tests) 16ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 11ms
 ✓ tests/unit/iss-202-form-rendering.test.tsx (5 tests) 11ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 9ms
 ✓ tests/unit/availability-time.test.ts (15 tests) 11ms
 ✓ tests/unit/components/button.test.tsx (33 tests) 12ms
 ✓ tests/unit/components/atom-contract.test.ts (16 tests) 9ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 8ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 9ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 8ms
 ✓ tests/unit/product-create-action.test.ts (13 tests) 7ms
 ✓ tests/unit/push-env.test.ts (33 tests) 8ms
 ✓ tests/unit/components/structure.test.tsx (19 tests) 6ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 6ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 7ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 6ms
 ✓ tests/unit/release-audit-checks.test.ts (26 tests) 5ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 5ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 8ms
 ✓ tests/unit/commerce-screen-defaults.test.tsx (16 tests) 5ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 5ms
 ✓ tests/unit/product-create-page.test.ts (2 tests) 4ms
 ✓ tests/unit/theming.test.ts (4 tests) 4ms
 ✓ tests/unit/seo.test.ts (18 tests) 3ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 4ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 4ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 4ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 2ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 2ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 2ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 3ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 2ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 1ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 2ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 2ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 2ms
 ✓ tests/unit/contact-inbox.test.ts (10 tests) 1ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 2ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 2ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 2ms
 ✓ tests/unit/session-token.test.ts (10 tests) 1ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 2ms
 ✓ tests/unit/payments.test.ts (7 tests) 1ms
 ✓ tests/unit/components/cn.test.ts (8 tests) 1ms
 ✓ tests/unit/pricing.test.ts (7 tests) 1ms
 ✓ tests/unit/totp.test.ts (4 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/order-proof-env-guard.test.ts (6 tests) 1ms
 ✓ tests/unit/availability-windows.test.ts (10 tests) 1ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 1ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/settings-form-labels.test.tsx (4 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/surfaces/setup-nav-badge.test.ts (5 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 0ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 0ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 0ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 0ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  89 passed (89)
      Tests  1211 passed (1211)
   Start at  02:15:32
   Duration  3.86s (transform 1.15s, setup 75ms, collect 1.96s, tests 1.10s, environment 2ms, prepare 157ms)
```

## Appended 2026-12-08T02:15:37.643Z

- **command**: `npx vitest run tests/unit/components/display.test.tsx tests/unit/components/atom-contract.test.ts tests/unit/storefront-slot-usage.test.ts tests/unit/commerce-screen-defaults.test.tsx tests/unit/theme-pack.test.ts tests/unit/screen-registry.test.ts`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/storefront-slot-usage.test.ts (14 tests) 19ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 31ms
 ✓ tests/unit/components/atom-contract.test.ts (16 tests) 14ms
 ✓ tests/unit/commerce-screen-defaults.test.tsx (16 tests) 6ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 4ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms

 Test Files  6 passed (6)
      Tests  96 passed (96)
   Start at  02:15:36
   Duration  681ms (transform 200ms, setup 21ms, collect 298ms, tests 74ms, environment 0ms, prepare 121ms)
```

## Appended 2026-12-08T03:04:07.527Z

- **command**: `npm run catalog:check`
- **exit**: 0

```text

> commerce-starter@0.1.0 catalog:check
> tsx scripts/generate-component-catalog.ts --check

[catalog] OK
```

## Appended 2026-12-08T03:04:07.527Z

- **command**: `npm run theme:check`
- **exit**: 0

```text

> commerce-starter@0.1.0 theme:check
> tsx scripts/generate-theme-css.ts --check

Theme CSS is current (75439 bytes; 8106 bytes gzip).
```

## Appended 2026-12-08T03:04:07.527Z

- **command**: `npx tsc --noEmit`
- **exit**: 0

```text

```

## Appended 2026-12-08T03:04:07.527Z

- **command**: `npm run lint`
- **exit**: 0

```text

> commerce-starter@0.1.0 lint
> next lint

✔ No ESLint warnings or errors
```

## Appended 2026-12-08T03:04:07.527Z

- **command**: `npx vitest run tests/unit`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/design-tokens.test.ts (276 tests) 321ms
 ✓ tests/unit/surfaces/admin-contract.test.tsx (65 tests) 87ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 30ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 77ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 46ms
 ✓ tests/unit/email.test.ts (6 tests) 66ms
 ✓ tests/unit/surfaces/palette-gate.test.ts (18 tests) 33ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 32ms
 ✓ tests/unit/i18n.test.ts (4 tests) 34ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 18ms
 ✓ tests/unit/components/form-controls.test.tsx (50 tests) 20ms
 ✓ tests/unit/components/atom-contract.test.ts (16 tests) 13ms
 ✓ tests/unit/availability-time.test.ts (15 tests) 18ms
 ✓ tests/unit/storefront-slot-usage.test.ts (14 tests) 19ms
 ✓ tests/unit/components/button.test.tsx (33 tests) 16ms
 ✓ tests/unit/iss-202-form-rendering.test.tsx (5 tests) 19ms
 ✓ tests/unit/push-env.test.ts (33 tests) 11ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 12ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 9ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 13ms
 ✓ tests/unit/components/structure.test.tsx (19 tests) 9ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 12ms
 ✓ tests/unit/product-create-action.test.ts (13 tests) 13ms
 ✓ tests/unit/release-audit-checks.test.ts (26 tests) 9ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 20ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 8ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 11ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 11ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 7ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 9ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 7ms
 ✓ tests/unit/commerce-screen-defaults.test.tsx (16 tests) 8ms
 ✓ tests/unit/product-create-page.test.ts (2 tests) 7ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 6ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 5ms
 ✓ tests/unit/seo.test.ts (18 tests) 7ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/theming.test.ts (4 tests) 7ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 7ms
 ✓ tests/unit/components/cn.test.ts (8 tests) 4ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 7ms
 ✓ tests/unit/contact-inbox.test.ts (10 tests) 5ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 5ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 4ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 3ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 6ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 3ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 5ms
 ✓ tests/unit/payments.test.ts (7 tests) 4ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 3ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 4ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 3ms
 ✓ tests/unit/session-token.test.ts (10 tests) 3ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 2ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 3ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/pricing.test.ts (7 tests) 2ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 4ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 2ms
 ✓ tests/unit/totp.test.ts (4 tests) 3ms
 ✓ tests/unit/availability-windows.test.ts (10 tests) 2ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 2ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 1ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 2ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 2ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 2ms
 ✓ tests/unit/order-proof-env-guard.test.ts (6 tests) 2ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 2ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 2ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 2ms
 ✓ tests/unit/settings-form-labels.test.tsx (4 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 2ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/surfaces/setup-nav-badge.test.ts (5 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/storage.test.ts (1 test) 1ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 1ms
 ✓ tests/unit/jobs.test.ts (1 test) 1ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  89 passed (89)
      Tests  1211 passed (1211)
   Start at  03:04:01
   Duration  6.03s (transform 1.80s, setup 128ms, collect 3.70s, tests 1.17s, environment 3ms, prepare 216ms)
```

## Appended 2026-12-08T03:38:31.276Z

- **command**: `npm run theme:check`
- **exit**: 0

```text

> commerce-starter@0.1.0 theme:check
> tsx scripts/generate-theme-css.ts --check

Theme CSS is current (75439 bytes; 8106 bytes gzip).
```

## Appended 2026-12-08T03:38:31.276Z

- **command**: `npm run catalog:check`
- **exit**: 0

```text

> commerce-starter@0.1.0 catalog:check
> tsx scripts/generate-component-catalog.ts --check

[catalog] OK
```

## Appended 2026-12-08T03:38:31.276Z

- **command**: `npx tsc --noEmit`
- **exit**: 0

```text

```

## Appended 2026-12-08T03:38:31.276Z

- **command**: `npm run lint`
- **exit**: 0

```text

> commerce-starter@0.1.0 lint
> next lint

✔ No ESLint warnings or errors
```

## Appended 2026-12-08T03:38:31.276Z

- **command**: `npx vitest run tests/unit`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/email.test.ts (6 tests) 601ms
   ✓ Email sender resolution (ISS-182) > passes the sender resolved from settings through to the transport  547ms
 ✓ tests/unit/design-tokens.test.ts (276 tests) 267ms
 ✓ tests/unit/admin-list-pagination.test.tsx (47 tests) 100ms
 ✓ tests/unit/surfaces/admin-contract.test.tsx (65 tests) 77ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 76ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 36ms
 ✓ tests/unit/i18n.test.ts (4 tests) 35ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 30ms
 ✓ tests/unit/surfaces/palette-gate.test.ts (18 tests) 27ms
 ✓ tests/unit/iss-202-form-rendering.test.tsx (5 tests) 15ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 17ms
 ✓ tests/unit/storefront-slot-usage.test.ts (14 tests) 20ms
 ✓ tests/unit/components/form-controls.test.tsx (50 tests) 19ms
 ✓ tests/unit/availability-time.test.ts (15 tests) 18ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 16ms
 ✓ tests/unit/components/atom-contract.test.ts (16 tests) 14ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 14ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 7ms
 ✓ tests/unit/components/button.test.tsx (33 tests) 16ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 11ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 9ms
 ✓ tests/unit/push-env.test.ts (33 tests) 11ms
 ✓ tests/unit/components/structure.test.tsx (19 tests) 9ms
 ✓ tests/unit/product-create-action.test.ts (13 tests) 10ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 10ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 9ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 7ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 9ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 8ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 8ms
 ✓ tests/unit/release-audit-checks.test.ts (26 tests) 8ms
 ✓ tests/unit/theming.test.ts (4 tests) 6ms
 ✓ tests/unit/commerce-screen-defaults.test.tsx (16 tests) 7ms
 ✓ tests/unit/seo.test.ts (18 tests) 5ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 4ms
 ✓ tests/unit/product-create-page.test.ts (2 tests) 7ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 4ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 5ms
 ✓ tests/unit/rejection-limiter.test.ts (3 tests) 4ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 4ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 4ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 3ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 3ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 3ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 3ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 2ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 2ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 2ms
 ✓ tests/unit/contact-inbox.test.ts (10 tests) 2ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 6ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/session-token.test.ts (10 tests) 2ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/components/cn.test.ts (8 tests) 2ms
 ✓ tests/unit/availability-windows.test.ts (10 tests) 2ms
 ✓ tests/unit/pricing.test.ts (7 tests) 2ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 2ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 2ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/order-proof-env-guard.test.ts (6 tests) 2ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 2ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 2ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/session-revocation-form.test.tsx (1 test) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/settings-form-labels.test.tsx (4 tests) 1ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 5ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/surfaces/setup-nav-badge.test.ts (5 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  92 passed (92)
      Tests  1262 passed (1262)
   Start at  03:38:25
   Duration  5.56s (transform 1.69s, setup 107ms, collect 2.90s, tests 1.65s, environment 2ms, prepare 209ms)
```

## Appended 2026-12-08T03:48:19.694Z

- **command**: `npm run theme:check`
- **exit**: 0

```text

> commerce-starter@0.1.0 theme:check
> tsx scripts/generate-theme-css.ts --check

Theme CSS is current (75439 bytes; 8106 bytes gzip).
```

## Appended 2026-12-08T03:48:19.694Z

- **command**: `npm run catalog:check`
- **exit**: 0

```text

> commerce-starter@0.1.0 catalog:check
> tsx scripts/generate-component-catalog.ts --check

[catalog] OK
```

## Appended 2026-12-08T03:48:19.694Z

- **command**: `npx tsc --noEmit`
- **exit**: 0

```text

```

## Appended 2026-12-08T03:48:19.694Z

- **command**: `npm run lint`
- **exit**: 0

```text

> commerce-starter@0.1.0 lint
> next lint

✔ No ESLint warnings or errors
```

## Appended 2026-12-08T03:48:19.694Z

- **command**: `npx vitest run tests/unit`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/email.test.ts (6 tests) 614ms
   ✓ Email sender resolution (ISS-182) > passes the sender resolved from settings through to the transport  559ms
 ✓ tests/unit/design-tokens.test.ts (276 tests) 268ms
 ✓ tests/unit/admin-list-pagination.test.tsx (47 tests) 105ms
 ✓ tests/unit/surfaces/admin-contract.test.tsx (65 tests) 82ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 81ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 38ms
 ✓ tests/unit/i18n.test.ts (4 tests) 35ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 31ms
 ✓ tests/unit/surfaces/palette-gate.test.ts (18 tests) 30ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 20ms
 ✓ tests/unit/components/form-controls.test.tsx (50 tests) 20ms
 ✓ tests/unit/storefront-slot-usage.test.ts (14 tests) 19ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 15ms
 ✓ tests/unit/availability-time.test.ts (15 tests) 24ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 18ms
 ✓ tests/unit/iss-202-form-rendering.test.tsx (5 tests) 16ms
 ✓ tests/unit/components/button.test.tsx (33 tests) 18ms
 ✓ tests/unit/components/atom-contract.test.ts (16 tests) 18ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 13ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 11ms
 ✓ tests/unit/push-env.test.ts (33 tests) 12ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 11ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 10ms
 ✓ tests/unit/product-create-action.test.ts (13 tests) 10ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 12ms
 ✓ tests/unit/components/structure.test.tsx (19 tests) 11ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 9ms
 ✓ tests/unit/release-audit-checks.test.ts (26 tests) 8ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 8ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 7ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 7ms
 ✓ tests/unit/commerce-screen-defaults.test.tsx (16 tests) 7ms
 ✓ tests/unit/product-create-page.test.ts (2 tests) 8ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 7ms
 ✓ tests/unit/theming.test.ts (4 tests) 9ms
 ✓ tests/unit/seo.test.ts (18 tests) 6ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 4ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 5ms
 ✓ tests/unit/rejection-limiter.test.ts (3 tests) 5ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 3ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 4ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 4ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 3ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 3ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 4ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 4ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 3ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 2ms
 ✓ tests/unit/session-token.test.ts (10 tests) 3ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 3ms
 ✓ tests/unit/contact-inbox.test.ts (10 tests) 3ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/components/cn.test.ts (8 tests) 3ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/pricing.test.ts (7 tests) 2ms
 ✓ tests/unit/availability-windows.test.ts (10 tests) 4ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 1ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 2ms
 ✓ tests/unit/order-proof-env-guard.test.ts (6 tests) 2ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 2ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 2ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 2ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 2ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/session-revocation-form.test.tsx (1 test) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 2ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/surfaces/setup-nav-badge.test.ts (5 tests) 5ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/settings-form-labels.test.tsx (4 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 2ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 1ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  92 passed (92)
      Tests  1262 passed (1262)
   Start at  03:48:13
   Duration  6.08s (transform 1.89s, setup 145ms, collect 3.18s, tests 1.74s, environment 3ms, prepare 228ms)
```
