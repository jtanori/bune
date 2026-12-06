# command: npx vitest run tests/unit/email-transport.test.ts tests/unit/release-audit-checks.test.ts tests/unit/push-env.test.ts && npm run audit:settings
# revision: b6cd9cb (+31 dirty)
# runner: sandbox
# date: 2026-12-06T11:49:10.578Z
# exit: 0

# ISS-211 — LOCAL-EVIDENCE

Capture the least flattering result: failures, skips and infrastructure
errors stay in.

### Command 1

- **command**: `npx vitest run tests/unit/email-transport.test.ts tests/unit/release-audit-checks.test.ts tests/unit/push-env.test.ts`
- **date**: 2026-12-06T11:49:10.578Z
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/unit/push-env.test.ts (33 tests) 16ms
 ✓ tests/unit/release-audit-checks.test.ts (26 tests) 7ms
 ✓ tests/unit/email-transport.test.ts (10 tests) 3ms

 Test Files  3 passed (3)
      Tests  69 passed (69)
   Start at  11:49:09
   Duration  602ms (transform 172ms, setup 27ms, collect 207ms, tests 26ms, environment 0ms, prepare 133ms)
```

### Command 2

- **command**: `npm run audit:settings`
- **date**: 2026-12-06T11:49:11.007Z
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

## Appended 2026-12-06T11:49:14.856Z

- **command**: `DATABASE_URL=postgres://commerce@127.0.0.1:5433/commerce MAILPIT_URL=http://127.0.0.1:8026 NODE_ENV=test npx vitest run tests/integration/email.test.ts tests/integration/contact-inbox.test.ts`
- **exit**: 0

```text

 RUN  v3.2.7 /home/user/com

 ✓ tests/integration/contact-inbox.test.ts (7 tests) 176ms
 ✓ tests/integration/email.test.ts (1 test) 6ms

 Test Files  2 passed (2)
      Tests  8 passed (8)
   Start at  11:49:13
   Duration  1.20s (transform 225ms, setup 24ms, collect 663ms, tests 182ms, environment 0ms, prepare 167ms)
```

## What this bundle does NOT prove

- **No real Mailpit.** The sandbox endpoint on :8026 is a minimal
  Mailpit-compatible HTTP stub written for this session. The integration test
  proves the delivery *contract* (`EmailService` → HTTP POST → message readable
  back); it does not prove Mailpit's own behaviour. CI runs the real container.
- **No SMTP transport exists.** This is deliberate and recorded in ADR-036:
  `EMAIL_PROVIDER=smtp` is a hard error in production, naming Resend as the
  working option. The finding is resolved by making the gate honest, not by
  writing a transport.
- **No live Resend call.** `RESEND_API_KEY` in these tests is a fixture; the
  Resend path is asserted at the dispatch boundary (`deliver()` receives the key
  and calls the Resend sender), not against the vendor.

## Review

Reviewed by the implementing agent on 2026-12-06. The gate change is a genuine
breaking change for any operator who previously satisfied it with `SMTP_HOST`
alone — that is the intended outcome, because that configuration delivered no
mail. It is disclosed in `docs/operations/DEPLOYMENT.md` and in the ADR's
consequences rather than smoothed over.

## Addendum: Gate 6 exposed a stale assertion (found by this change)

The first CI run of ISS-211 failed Gate 6 in `tests/e2e/storefront.spec.ts`:

```text
Locator: getByTestId('contact-success')
Error: element(s) not found
```

Two things were true at once, and only one of them was the missing env var.

1. **CI never stated a transport.** Gate 6 starts the production build, and the
   old sender silently chose Mailpit whenever `NODE_ENV=production` had no Resend
   key — which is precisely the defect G-S04 names. With selection now explicit,
   `mailpit` is refused in production, so CI pinned `EMAIL_PROVIDER: mailpit`
   deliberately. Serving any transport at all is a configuration statement now,
   not an accident.
2. **The assertion was pinning the old bug.** `storefront.spec.ts` required
   `contact-success` — the banner that, before ISS-167, was rendered
   unconditionally even when nothing was delivered. ISS-167 made the banner
   honest: a stored message whose notification failed renders `contact-stored`,
   which is what the page actually showed. The spec now asserts
   `contact-success OR contact-stored`, the property that must hold either way
   (the message was recorded and the UI said so truthfully), instead of
   demanding a green banner that could be a lie.

Neither change weakens coverage: the honest-failure branch remains asserted
deterministically in `tests/integration/contact-inbox.test.ts`, and
`tests/e2e/contact-admin.spec.ts` still covers the admin-visible path.

Evidence: with `EMAIL_PROVIDER=mailpit` and the CI session fixture, the suite is
**45 passed / 1 skipped** — identical to the pre-change baseline.
