# command: npm run typecheck && npm run lint && npx vitest run tests/unit/session-token.test.ts tests/unit/sync-issue-state.test.ts && npx vitest run tests/unit
# revision: b6cd9cb (+30 dirty)
# runner: sandbox
# date: 2026-12-06T11:48:54.246Z
# exit: 0

# ISS-212 — LOCAL-EVIDENCE

Capture the least flattering result: failures, skips and infrastructure
errors stay in.

### Command 1

- **command**: `npm run typecheck`
- **date**: 2026-12-06T11:48:54.246Z
- **exit**: 0

```text

> commerce-starter@0.1.0 typecheck
> tsc --noEmit
```

### Command 2

- **command**: `npm run lint`
- **date**: 2026-12-06T11:48:56.295Z
- **exit**: 0

```text

> commerce-starter@0.1.0 lint
> next lint

✔ No ESLint warnings or errors
```

### Command 3

- **command**: `npx vitest run tests/unit/session-token.test.ts tests/unit/sync-issue-state.test.ts`
- **date**: 2026-12-06T11:48:57.387Z
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/sync-issue-state.test.ts (12 tests) 10ms
 ✓ tests/unit/session-token.test.ts (10 tests) 4ms

 Test Files  2 passed (2)
      Tests  22 passed (22)
   Start at  11:48:56
   Duration  470ms (transform 79ms, setup 23ms, collect 79ms, tests 15ms, environment 0ms, prepare 157ms)
```

### Command 4

- **command**: `npx vitest run tests/unit`
- **date**: 2026-12-06T11:49:01.411Z
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/email.test.ts (6 tests) 529ms
   ✓ Email sender resolution (ISS-182) > passes the sender resolved from settings through to the transport  484ms
 ✓ tests/unit/settings-audit.test.ts (8 tests) 58ms
 ✓ tests/unit/legal-compliance.test.tsx (30 tests) 51ms
 ✓ tests/unit/i18n.test.ts (4 tests) 24ms
 ✓ tests/unit/role-source-static.test.ts (6 tests) 21ms
 ✓ tests/unit/settings-registry.test.ts (14 tests) 13ms
 ✓ tests/unit/headless-cors.test.ts (7 tests) 10ms
 ✓ tests/unit/legal-review.test.tsx (9 tests) 9ms
 ✓ tests/unit/push-env.test.ts (33 tests) 9ms
 ✓ tests/unit/sync-issue-state.test.ts (12 tests) 7ms
 ✓ tests/unit/compliance-rendering.test.tsx (5 tests) 9ms
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests) 8ms
 ✓ tests/unit/release-audit-checks.test.ts (26 tests) 6ms
 ✓ tests/unit/payments-outbound.test.ts (19 tests) 10ms
 ✓ tests/unit/ai-deliverables.test.ts (3 tests) 8ms
 ✓ tests/unit/deploy-iss159.test.ts (22 tests) 6ms
 ✓ tests/unit/compliance-readiness.test.ts (25 tests) 9ms
 ✓ tests/unit/compliance-registry.test.ts (14 tests) 5ms
 ✓ tests/unit/marketing-prompts.test.ts (10 tests) 6ms
 ✓ tests/unit/evidence-hygiene.test.ts (11 tests) 4ms
 ✓ tests/unit/session-token.test.ts (10 tests) 2ms
 ✓ tests/unit/zod4-compat.test.ts (4 tests) 5ms
 ✓ tests/unit/pg-error-unwrap.test.ts (7 tests) 4ms
 ✓ tests/unit/seo.test.ts (18 tests) 5ms
 ✓ tests/unit/openapi-spec.test.ts (8 tests) 3ms
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests) 3ms
 ✓ tests/unit/order-proof.test.ts (12 tests) 4ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 3ms
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests) 4ms
 ✓ tests/unit/sync-issue-plans.test.ts (11 tests) 3ms
 ✓ tests/unit/settings-values.test.ts (13 tests) 2ms
 ✓ tests/unit/register-role-guard.test.ts (9 tests) 2ms
 ✓ tests/unit/migration-safety.test.ts (15 tests) 2ms
 ✓ tests/unit/product-customizations.test.ts (10 tests) 2ms
 ✓ tests/unit/worker-route.test.ts (3 tests) 3ms
 ✓ tests/unit/compliance-source-static.test.ts (9 tests) 4ms
 ✓ tests/unit/contact-inbox.test.ts (10 tests) 2ms
 ✓ tests/unit/newsletter-csv.test.ts (6 tests) 4ms
 ✓ tests/unit/llm-config.test.ts (7 tests) 1ms
 ✓ tests/unit/totp.test.ts (4 tests) 2ms
 ✓ tests/unit/i18n-scanner.test.ts (6 tests) 2ms
 ✓ tests/unit/payments.test.ts (7 tests) 1ms
 ✓ tests/unit/pricing.test.ts (7 tests) 1ms
 ✓ tests/unit/deploy-vercel.test.ts (4 tests) 1ms
 ✓ tests/unit/order-authorization.test.ts (14 tests) 2ms
 ✓ tests/unit/checkout-navigation.test.ts (8 tests) 1ms
 ✓ tests/unit/production-guard.test.ts (5 tests) 1ms
 ✓ tests/unit/deploy-ci-assert.test.ts (6 tests) 1ms
 ✓ tests/unit/db-urls.test.ts (8 tests) 1ms
 ✓ tests/unit/theming.test.ts (4 tests) 1ms
 ✓ tests/unit/owner-claim.test.ts (6 tests) 2ms
 ✓ tests/unit/owner-governance.test.ts (7 tests) 1ms
 ✓ tests/unit/screen-props.test.ts (4 tests) 1ms
 ✓ tests/unit/migration-phase.test.ts (4 tests) 1ms
 ✓ tests/unit/setup-wizard.test.ts (7 tests) 1ms
 ✓ tests/unit/permissions.test.ts (5 tests) 1ms
 ✓ tests/unit/deploy-preflight.test.ts (4 tests) 1ms
 ✓ tests/unit/checkout-identity-source.test.ts (6 tests) 1ms
 ✓ tests/unit/db-url-usage.test.ts (8 tests) 1ms
 ✓ tests/unit/deploy-rollback-policy.test.ts (7 tests) 1ms
 ✓ tests/unit/screen-registry.test.ts (4 tests) 1ms
 ✓ tests/unit/jobs.test.ts (1 test) 0ms
 ✓ tests/unit/theme-pack.test.ts (3 tests) 1ms
 ✓ tests/unit/theme-activation.test.ts (3 tests) 1ms
 ✓ tests/unit/jitsi.test.ts (3 tests) 1ms
 ✓ tests/unit/db-client-options.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-slots.test.ts (2 tests) 1ms
 ✓ tests/unit/order-proof-env-guard.test.ts (3 tests) 1ms
 ✓ tests/unit/booking-state-machine.test.ts (3 tests) 0ms
 ✓ tests/unit/legal-disclaimer.test.ts (3 tests) 0ms
 ✓ tests/unit/drill-cli.test.ts (2 tests) 0ms
 ✓ tests/unit/smoke.test.ts (1 test) 0ms
 ✓ tests/unit/storage.test.ts (1 test) 0ms

 Test Files  73 passed (73)
      Tests  619 passed (619)
   Start at  11:48:57
   Duration  3.39s (transform 998ms, setup 104ms, collect 1.70s, tests 892ms, environment 2ms, prepare 122ms)
```

## Appended 2026-12-06T11:49:20.210Z

- **command**: `DATABASE_URL=postgres://commerce@127.0.0.1:5433/commerce NODE_ENV=test npx vitest run tests/integration/session-signing.test.ts`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/integration/session-signing.test.ts (6 tests) 97ms

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  11:49:18
   Duration  1.08s (transform 156ms, setup 24ms, collect 621ms, tests 97ms, environment 0ms, prepare 148ms)
```

## Appended 2026-12-06T11:49:20.210Z

- **command**: `npm run audit:settings`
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

## What this bundle does NOT prove

Stated explicitly, because the difference between "verified" and "not attempted"
is the whole point of the standard.

- ~~**Gate 6 (Playwright) was not run.**~~ **Superseded — Gate 6 was run and
  initially FAILED.** The first CI run of this change failed Gate 6 because the
  production build started by Playwright had no `BETTER_AUTH_SECRET`, so the
  first login threw `SessionSigningKeyMissingError` and the auth/admin journeys
  timed out on navigation. That is the guard working: the fix was to provision a
  CI fixture (as `ORDER_PROOF_SECRET` already does), never to add a fallback.
  Re-run against a production server with the CI fixture: **45 passed, 1
  skipped** — the same result as the pre-change baseline. A static guard was
  added to `order-proof-env-guard.test.ts` so this is caught in Gate 3 (ms)
  rather than Gate 6 (16 min).
- **`BETTER_AUTH_URL` is still read by nothing.** It is canonical-origin link
  building with no runtime consumer. Removing it from the templates needs a
  decision about absolute links in email, so it stays recorded in
  `KNOWN_UNREAD` rather than deleted to make the report look clean.
- **The legacy-token switch was not exercised against a long-lived deployment.**
  The unit and integration tests toggle it directly; the operational instruction
  (flip `SESSION_TOKEN_LEGACY_ACCEPT=false` one TTL after deploy) is untested in
  the field by definition.

## Review

Reviewed by the implementing agent on 2026-12-06. The two blockers above are
known and disclosed rather than worked around: no test was weakened, skipped or
removed to produce this bundle, and the baseline before the change was 592 unit
tests in 71 files (this bundle records 619 in 73, i.e. +27 across the two new
files and the tracker additions in the same change).
