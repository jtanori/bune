# command: npm run typecheck && npm run lint && npm run test:unit && npm run catalog:check && npm run audit:settings && npm run evidence:check && npx tsx scripts/sync-issue-state.ts
# revision: 3fd9963 (+28 dirty)
# runner: sandbox
# date: 2026-12-06T22:38:42.540Z
# exit: 0

# ISS-166 — LOCAL-EVIDENCE

Capture the least flattering result: failures, skips and infrastructure
errors stay in.

### Command 1

- **command**: `npm run typecheck`
- **date**: 2026-12-06T22:38:42.540Z
- **exit**: 0

```text

> commerce-starter@0.1.0 typecheck
> tsc --noEmit
```

### Command 2

- **command**: `npm run lint`
- **date**: 2026-12-06T22:38:44.674Z
- **exit**: 0

```text

> commerce-starter@0.1.0 lint
> next lint

✔ No ESLint warnings or errors
```

### Command 3

- **command**: `npm run test:unit`
- **date**: 2026-12-06T22:38:49.770Z
- **exit**: 0

```text

> commerce-starter@0.1.0 test:unit
> vitest run tests/unit


 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/design-tokens.test.ts (276 tests) 265ms
 ✓ tests/unit/components/display.test.tsx (43 tests) 40ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 72ms
 ✓ tests/unit/email.test.ts (6 tests) 498ms
   ✓ Email sender resolution (ISS-182) > passes the sender resolved from settings through to the transport  467ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 45ms
 ✓ tests/unit/i18n.test.ts (4 tests) 33ms
 ✓ tests/unit/sync-issue-state.test.ts (27 tests) 29ms
 ✓ tests/unit/components/form-controls.test.tsx (50 tests) 25ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 29ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 16ms
 ✓ tests/unit/components/button.test.tsx (30 tests) 17ms
 ✓ tests/unit/push-env.test.ts (33 tests) 12ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 13ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 8ms
 ✓ tests/unit/components/atom-contract.test.ts (15 tests) 16ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 10ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 12ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 8ms
 ✓ tests/unit/components/structure.test.tsx (19 tests) 10ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 9ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 11ms
 ✓ tests/unit/release-audit-checks.test.ts (26 tests) 8ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 8ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 7ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 7ms
 ✓ tests/unit/seo.test.ts (18 tests) 5ms
 ✓ tests/unit/components/cn.test.ts (8 tests) 4ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 7ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 5ms
 ✓ tests/unit/theming.test.ts (4 tests) 6ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 5ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 4ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 4ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 3ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 4ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 3ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 3ms
 ✓ tests/unit/sync-issue-plans.test.ts (11 tests) 3ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 3ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 3ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 2ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 3ms
 ✓ tests/unit/payments.test.ts (7 tests) 2ms
 ✓ tests/unit/contact-inbox.test.ts (10 tests) 2ms
 ✓ tests/unit/session-token.test.ts (10 tests) 2ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 2ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 2ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 2ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/pricing.test.ts (7 tests) 2ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 1ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 2ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 1ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 1ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 1ms
 ✓ tests/unit/order-proof-env-guard.test.ts (6 tests) 1ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 2ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 1ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 1ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 0ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms

 Test Files  80 passed (80)
      Tests  1078 passed (1078)
   Start at  22:38:45
   Duration  4.52s (transform 1.30s, setup 99ms, collect 2.29s, tests 1.32s, environment 2ms, prepare 197ms)
```

### Command 4

- **command**: `npm run catalog:check`
- **date**: 2026-12-06T22:38:50.074Z
- **exit**: 0

```text

> commerce-starter@0.1.0 catalog:check
> tsx scripts/generate-component-catalog.ts --check

[catalog] OK
```

### Command 5

- **command**: `npm run audit:settings`
- **date**: 2026-12-06T22:38:50.609Z
- **exit**: 0

```text

> commerce-starter@0.1.0 audit:settings
> tsx scripts/check-settings-audit.ts

[PASS] settings-documented (block): all 46 registry variables are declared in an env template
[WARN] settings-classified (warn): read but unclassified (classify in registry.ts or move to scripts/): ALLOW_DEMO_SEED, CONEKTA_SECRET_KEY, CONTACT_EMAIL, DATABASE_URL_UNPOOLED, DIRECT_DATABASE_URL, MAILPIT_URL, POSTGRES_URL, POSTGRES_URL_NON_POOLING, THEME_PACKS
[PASS] settings-no-dead-vars (block): 7 known-unread variables are recorded in SETTINGS-MATRIX §6; no new ones
[PASS] settings-no-ambient-admin-reads (block): no admin setting is read straight from process.env in src/
[PASS] settings-copy-translated (block): all 15 admin settings have labels and help text in messages/en.json + messages/es-MX.json
[PASS] settings-secrets-unrendered (block): 14 secrets carry no UI copy and cannot be rendered
[PASS] settings-module-default-off (block): generated deliverables default off and no source or migration seeds it on
[PASS] settings-classification (warn): 14 secret / 17 config var / 15 admin setting — record of truth: docs/operations/SETTINGS-MATRIX.md
Settings audit (category 13): passed
```

### Command 6

- **command**: `npm run evidence:check`
- **date**: 2026-12-06T22:38:50.961Z
- **exit**: 0

```text

> commerce-starter@0.1.0 evidence:check
> tsx scripts/check-evidence-hygiene.ts

[PASS] evidence-no-ansi (block): 46 evidence file(s) clean
[PASS] evidence-no-credentials (block): no credential-shaped URLs
[WARN] evidence-provenance-header (warn): 1 bundle(s) without a full header (new bundles: npx tsx scripts/capture-evidence.ts; pre-standard records: reports/LEGACY-EVIDENCE.md): reports/ISS-157-VERIFICATION.md (command, revision, runner, date, exit)
[PASS] evidence-review-section (warn): no empty review sections
Evidence hygiene: passed
```

### Command 7

- **command**: `npx tsx scripts/sync-issue-state.ts`
- **date**: 2026-12-06T22:38:52.042Z
- **exit**: 0

```text
[sync-state] DRY-RUN · 64 spec(s) · 2 to close · 3 need review · 13 already closed
[sync-state]   skip   ISS-101   —             no GitHub issue linked
[sync-state]   skip   ISS-102   —             no GitHub issue linked
[sync-state]   skip   ISS-103   —             no GitHub issue linked
[sync-state]   skip   ISS-104   —             no GitHub issue linked
[sync-state]   skip   ISS-105   —             no GitHub issue linked
[sync-state]   skip   ISS-106   —             no GitHub issue linked
[sync-state]   skip   ISS-107   —             no GitHub issue linked
[sync-state]   skip   ISS-108   —             no GitHub issue linked
[sync-state]   skip   ISS-109   —             no GitHub issue linked
[sync-state]   skip   ISS-110   —             no GitHub issue linked
[sync-state]   skip   ISS-111   —             no GitHub issue linked
[sync-state]   skip   ISS-112   —             no GitHub issue linked
[sync-state]   skip   ISS-113   —             no GitHub issue linked
[sync-state]   synced ISS-114   #15   closed  Done, and the issue is already closed
[sync-state]   skip   ISS-115   —             no GitHub issue linked
[sync-state]   synced ISS-116   #18   closed  Done, and the issue is already closed
[sync-state]   skip   ISS-117   —             no GitHub issue linked
[sync-state]   skip   ISS-118   —             no GitHub issue linked
[sync-state]   skip   ISS-119   —             no GitHub issue linked
[sync-state]   skip   ISS-120   —             no GitHub issue linked
[sync-state]   synced ISS-121   #29   closed  Done, and the issue is already closed
[sync-state]   skip   ISS-122   —             no GitHub issue linked
[sync-state]   synced ISS-123   #50   closed  Done, and the issue is already closed
[sync-state]   synced ISS-124   #51   closed  Done, and the issue is already closed
[sync-state]   synced ISS-125   #52   closed  Done, and the issue is already closed
[sync-state]   synced ISS-126   #53   closed  Done, and the issue is already closed
[sync-state]   skip   ISS-127   #54   open    still open work
[sync-state]   synced ISS-128   #57   closed  Done, and the issue is already closed
[sync-state]   synced ISS-129   #59   closed  Done, and the issue is already closed
[sync-state]   REVIEW ISS-130   #60   open    Verification — confirm evidence, then close by hand
[sync-state]   skip   ISS-131   —             no GitHub issue linked
[sync-state]   skip   ISS-156   #77   open    still open work
[sync-state]   REVIEW ISS-157   #78   closed  Verification — confirm evidence, then close by hand
[sync-state]   skip   ISS-158   #79   open    still open work
[sync-state]   REVIEW ISS-159   #80   open    Verification — confirm evidence, then close by hand
[sync-state]   skip   ISS-160   #81   open    still open work
[sync-state]   skip   ISS-161   #82   open    still open work
[sync-state]   skip   ISS-162   #83   open    still open work
[sync-state]   skip   ISS-163   #84   open    still open work
[sync-state]   skip   ISS-164   #85   open    still open work
[sync-state]   synced ISS-165   #86   closed  Done, and the issue is already closed
[sync-state]   skip   ISS-166   #87   open    still open work
[sync-state]   synced ISS-167   #88   closed  Done, and the issue is already closed
[sync-state]   skip   ISS-170   —             no GitHub issue linked
[sync-state]   skip   ISS-180   —             no GitHub issue linked
[sync-state]   skip   ISS-181   —             no GitHub issue linked
[sync-state]   skip   ISS-182   —             no GitHub issue linked
[sync-state]   CLOSE  ISS-200   #106  open    spec is Done — safe to close
[sync-state]   CLOSE  ISS-201   #107  open    spec is Done — safe to close
[sync-state]   skip   ISS-202   #108  open    still open work
[sync-state]   skip   ISS-203   #109  open    still open work
[sync-state]   skip   ISS-204   #110  open    still open work
[sync-state]   skip   ISS-205   #111  open    still open work
[sync-state]   skip   ISS-206   #112  open    still open work
[sync-state]   skip   ISS-207   #113  open    still open work
[sync-state]   skip   ISS-208   #114  open    still open work
[sync-state]   skip   ISS-210   #115  open    still open work
[sync-state]   synced ISS-211   #118  closed  Done, and the issue is already closed
[sync-state]   synced ISS-212   #119  closed  Done, and the issue is already closed
[sync-state]   skip   ISS-213   #125  open    still open work
[sync-state]   skip   EPIC-010 (EPIC-010-post-baseline-hardening.md) #1    open    epic container — never auto-closed
[sync-state]   skip   EPIC-011 (EPIC-011-merchant-growth-features.md) —             no GitHub issue linked
[sync-state]   skip   EPIC-011 (EPIC-011-storefront-polish-and-release.md) —             no GitHub issue linked
[sync-state]   skip   EPIC-012 (EPIC-012-legal-compliance-and-communications.md) —             no GitHub issue linked
[sync-state] 3 Verification spec(s) are NOT auto-closed. Confirm the evidence bundle, then: gh issue close <n> -c "Evidence: <link>"
[sync-state] 20 Done spec(s) have no GitHub issue linked, so there is nothing to close: ISS-101, ISS-103, ISS-105, ISS-106, ISS-107, ISS-108, ISS-109, ISS-110, ISS-111, ISS-112, ISS-113, ISS-115, ISS-117, ISS-119, ISS-120, ISS-122, ISS-170, ISS-180, ISS-181, ISS-182. Add "- **GitHub**: #<n>" once an issue exists.
[sync-state] 13 Done spec(s) already have their issue closed: #15, #18, #29, #50, #51, #52, #53, #57, #59, #86, #88, #118, #119. Nothing to write.
[sync-state] no writes. Re-run with --apply to close the Done issues.
```

## CI

- **run**: 47711831536 (PR #128, head `b04fe12`) — the run for the PR's final head.
- **earlier run**: 47711412125 (`84ca367`) — same 9/9 result before this note was added.
- **result**: all checks pass — Full System Verification (static, unit, integration, production build, Playwright, themed E2E) 3m43s, schema drift, migration phase, migration rehearsal, dependency audit, secret scan, GitGuardian, Vercel.
- **note**: the integration suite ran on CI with the compose stack. It cannot run in the authoring sandbox, which has no Postgres (`ECONNREFUSED` on 5433); that is why it is listed here rather than above.
