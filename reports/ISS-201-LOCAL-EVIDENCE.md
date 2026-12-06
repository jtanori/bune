# command: npm run typecheck && npm run lint && npm run catalog:check && npm run test -- tests/unit/components && npm run test:unit
# revision: 783366e (+40 dirty)
# runner: sandbox
# date: 2026-12-06T18:35:35.247Z
# exit: 0

# ISS-201 — LOCAL-EVIDENCE

Capture the least flattering result: failures, skips and infrastructure
errors stay in.

### Command 1

- **command**: `npm run typecheck`
- **date**: 2026-12-06T18:35:35.247Z
- **exit**: 0

```text

> commerce-starter@0.1.0 typecheck
> tsc --noEmit
```

### Command 2

- **command**: `npm run lint`
- **date**: 2026-12-06T18:35:37.177Z
- **exit**: 0

```text

> commerce-starter@0.1.0 lint
> next lint

✔ No ESLint warnings or errors
```

### Command 3

- **command**: `npm run catalog:check`
- **date**: 2026-12-06T18:35:37.477Z
- **exit**: 0

```text

> commerce-starter@0.1.0 catalog:check
> tsx scripts/generate-component-catalog.ts --check

[catalog] OK
```

### Command 4

- **command**: `npm run test -- tests/unit/components`
- **date**: 2026-12-06T18:35:42.239Z
- **exit**: 0

```text

> commerce-starter@0.1.0 test
> vitest run tests/unit tests/unit/components


 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/design-tokens.test.ts (276 tests) 252ms
 ✓ tests/unit/email.test.ts (6 tests) 463ms
   ✓ Email sender resolution (ISS-182) > passes the sender resolved from settings through to the transport  417ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 64ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 42ms
 ✓ tests/unit/i18n.test.ts (4 tests) 26ms
 ✓ tests/unit/components/form-controls.test.tsx (50 tests) 27ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 25ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 11ms
 ✓ tests/unit/components/button.test.tsx (30 tests) 12ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 16ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 11ms
 ✓ tests/unit/components/atom-contract.test.ts (15 tests) 15ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 8ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 5ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 13ms
 ✓ tests/unit/push-env.test.ts (33 tests) 11ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 8ms
 ✓ tests/unit/components/structure.test.tsx (19 tests) 10ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 8ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 8ms
 ✓ tests/unit/sync-issue-state.test.ts (7 tests) 7ms
 ✓ tests/unit/release-audit-checks.test.ts (24 tests) 6ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 7ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 6ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 6ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 5ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 6ms
 ✓ tests/unit/theming.test.ts (4 tests) 4ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 3ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 4ms
 ✓ tests/unit/seo.test.ts (18 tests) 5ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 5ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 3ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 3ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 3ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 2ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 3ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/sync-issue-plans.test.ts (11 tests) 2ms
 ✓ tests/unit/contact-inbox.test.ts (10 tests) 2ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 2ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 2ms
 ✓ tests/unit/components/cn.test.ts (8 tests) 4ms
 ✓ tests/unit/pricing.test.ts (7 tests) 1ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 1ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 1ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 1ms
 ✓ tests/unit/order-proof-env-guard.test.ts (3 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 0ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  78 passed (78)
      Tests  1033 passed (1033)
   Start at  18:35:37
   Duration  4.25s (transform 1.20s, setup 105ms, collect 2.13s, tests 1.16s, environment 2ms, prepare 203ms)
```

### Command 5

- **command**: `npm run test:unit`
- **date**: 2026-12-06T18:35:47.020Z
- **exit**: 0

```text

> commerce-starter@0.1.0 test:unit
> vitest run tests/unit


 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/email.test.ts (6 tests) 526ms
   ✓ Email sender resolution (ISS-182) > passes the sender resolved from settings through to the transport  472ms
 ✓ tests/unit/design-tokens.test.ts (276 tests) 224ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 55ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 47ms
 ✓ tests/unit/components/form-controls.test.tsx (50 tests) 22ms
 ✓ tests/unit/i18n.test.ts (4 tests) 32ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 25ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 15ms
 ✓ tests/unit/components/atom-contract.test.ts (15 tests) 17ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 13ms
 ✓ tests/unit/components/button.test.tsx (30 tests) 15ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 13ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 17ms
 ✓ tests/unit/push-env.test.ts (33 tests) 11ms
 ✓ tests/unit/components/structure.test.tsx (19 tests) 9ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 12ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 13ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 18ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 8ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 6ms
 ✓ tests/unit/sync-issue-state.test.ts (7 tests) 7ms
 ✓ tests/unit/release-audit-checks.test.ts (24 tests) 6ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 9ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 8ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 5ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 5ms
 ✓ tests/unit/seo.test.ts (18 tests) 5ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 6ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 11ms
 ✓ tests/unit/theming.test.ts (4 tests) 4ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 4ms
 ✓ tests/unit/components/cn.test.ts (8 tests) 4ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 3ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 3ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 2ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 3ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 2ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 2ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 4ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 2ms
 ✓ tests/unit/sync-issue-plans.test.ts (11 tests) 3ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 2ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/contact-inbox.test.ts (10 tests) 2ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 2ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 2ms
 ✓ tests/unit/pricing.test.ts (7 tests) 2ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 1ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 1ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 2ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/order-proof-env-guard.test.ts (3 tests) 1ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 0ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 1ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  78 passed (78)
      Tests  1033 passed (1033)
   Start at  18:35:42
   Duration  4.27s (transform 1.25s, setup 117ms, collect 2.15s, tests 1.24s, environment 2ms, prepare 132ms)
```

## Appended 2026-12-06T18:40:26.680Z

- **command**: `gh pr checks 123`
- **exit**: 0

```text
Dependency audit (npm, production)	pass	25s	https://github.com/jtanori/com/actions/runs/47686328620/job/146198551523
Full System Verification (Static, Unit, Integration, Build)	pass	3m15s	https://github.com/jtanori/com/actions/runs/47686328620/job/146198551593
GitGuardian Security Checks	pass	1s	https://dashboard.gitguardian.com
Migration phase	pass	23s	https://github.com/jtanori/com/actions/runs/47686328620/job/146198551371
Migration rehearsal	pass	33s	https://github.com/jtanori/com/actions/runs/47686328620/job/146198551758
Schema drift	pass	25s	https://github.com/jtanori/com/actions/runs/47686328620/job/146198551645
Secret scan (gitleaks)	pass	6s	https://github.com/jtanori/com/actions/runs/47686328620/job/146198551551
Vercel	pass	0	https://vercel.com/jaime-tanoris-projects/commerce-starter/CqUS2ybG9qda1jAoaP1nkQJFcyqD
Vercel Preview Comments	pass	0	https://vercel.com/github
```
