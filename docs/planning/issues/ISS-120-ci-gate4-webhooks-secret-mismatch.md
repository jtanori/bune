# ISS-120: Fix CI Gate 4 — webhook route tests fail under CI webhook secrets, blocking Gates 5-6 repo-wide

- **Status**: Open
- **Epic**: Cross-cutting (CI / verification infrastructure) — blocks honest verification closure for EPIC-010 and EPIC-011
- **Priority**: P1 (High)
- **Labels**: `ci`, `testing`, `payments`, `infrastructure`
- **Subsystem**: `.github/workflows/ci.yml`, `tests/integration/webhooks.test.ts`, `src/app/api/webhooks/{stripe,conekta}/route.ts`
- **Filed**: 2026-12-03, from the PR #23 review (comment review 6165058940, finding B1 fallout)

## Problem & Audit Evidence

Gate 4 ("Live Integration Tests") fails on **every** recent CI run: 0 successes in the last 100
runs of the `Commerce Starter Verification Gates` workflow (surveyed 2026-12-03, back through
2026-12-02T06:13Z). The identical assertion appears on `main` (run 47043470819) and on PR #23
(run 47053768086):

~~~
tests/integration/webhooks.test.ts:84:29 — AssertionError: expected 400 to be 200
~~~

### Root cause (identified by inspection; confirmation repro in Scope step 1)

1. The route tests sign webhook fixtures with hardcoded dev secrets — Stripe
   `whsec_default_dev_secret` (`tests/integration/webhooks.test.ts:58`), Conekta
   `key_default_dev_secret` (`:117`) — and call the route handlers in-process **without stubbing
   the webhook-secret env vars**.
2. The handlers call `paymentService.processWebhook({ provider, rawBody, signatureHeader })`
   with **no explicit `secret`** (`src/app/api/webhooks/stripe/route.ts:17-21`), so the adapter
   resolves `process.env.STRIPE_WEBHOOK_SECRET || "whsec_default_dev_secret"`
   (`src/modules/payments/stripe.ts:43,90`; Conekta analogous).
3. CI sets `STRIPE_WEBHOOK_SECRET: whsec_test_ci_secret` and
   `CONEKTA_WEBHOOK_SECRET: whsec_conekta_ci_secret` (`.github/workflows/ci.yml:20-22`) →
   signing/verification secret mismatch → `verifyWebhookSignature` fails → the handler's
   fail-closed catch returns **400** (`route.ts:23-26`) → both route tests fail in CI.
4. Local dev leaves the webhook-secret vars unset → the dev-default fallback matches the test
   fixtures → tests pass. A CI-vs-dev environment divergence, not a product bug.

### Impact

- The Gate 4 failure aborts the workflow **before Gate 5 (production build) and Gate 6
  (Playwright E2E)** — every PR and every push to `main` currently gets zero build/E2E signal.
- This masked a real regression: PR #23's checkout rewiring breaks `checkout-journey.spec.ts`
  in unconfigured and CI-fake-key environments (PR #23 review, finding B1) and CI never ran to
  show it.
- `docs/planning/VERIFICATION-DEBT.md` entries referencing `webhooks.test.ts` cannot be paid off
  while this gate is red.

### Contrast (the fix pattern already exists in-repo)

PR #23's new `tests/integration/payments-checkout.test.ts` passes `secret` explicitly to
`processWebhook` and produced **no** failure annotation in CI Gate 4 — the env-coupled route
tests are the outliers.

## Scope & Implementation Plan

1. **Confirm the repro on a Docker-capable host** (not reproducible in the filing sandbox — no
   Docker; log fetch is egress-blocked, so confirmation is part of this issue):
   ~~~bash
   docker compose up -d
   npx vitest run tests/integration/webhooks.test.ts    # expected: PASS (dev-default secrets)
   STRIPE_WEBHOOK_SECRET=whsec_test_ci_secret CONEKTA_WEBHOOK_SECRET=whsec_conekta_ci_secret \
     npx vitest run tests/integration/webhooks.test.ts  # expected: FAIL 400 vs 200 (CI parity)
   ~~~
2. Fix the env coupling. Choose one and record the rationale in the fix PR:
   - **A (test-local; recommended)**: `vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_default_dev_secret")`
     and the Conekta equivalent in the route tests (restore in `afterEach`). Keeps `ci.yml`
     secret-divergence realism; touches no handler or product code.
   - **B (CI config)**: set the `ci.yml` webhook secrets to the dev-default fixture values.
     Simplest; reduces CI/prod secret-divergence coverage.
   - **C (testability)**: introduce an explicit secret-injection path for the route handlers.
     Larger change; only if A and B are rejected.
   Fix **both** provider route tests — the Conekta test has the identical mismatch
   (`key_default_dev_secret` vs `whsec_conekta_ci_secret`); only the Stripe assertion reached
   the run annotations.
3. Do **not** weaken assertions or relax signature verification (AGENTS.md non-negotiable; see
   Security considerations).
4. Re-run full CI on the fix branch: Gates 1-6 must complete with **no skipped gates**.
5. Triage Gate 6 output — the first true E2E signal in days. Expect
   `tests/e2e/checkout-journey.spec.ts` to fail if PR #23 merges as-is (cross-ref B1); file
   separate issues per distinct E2E failure rather than absorbing them here.
6. Update `docs/planning/VERIFICATION-DEBT.md` when the deferred payments/webhooks items can be
   paid off.

## Acceptance Criteria

- [ ] AC-1: With CI-parity env (`STRIPE_WEBHOOK_SECRET=whsec_test_ci_secret`,
      `CONEKTA_WEBHOOK_SECRET=whsec_conekta_ci_secret`, live Postgres),
      `npx vitest run tests/integration/webhooks.test.ts` passes for both provider route tests.
- [ ] AC-2: No assertion was weakened, no signature verification relaxed, and no real secrets
      were committed (fixtures remain dev-only values).
- [ ] AC-3: The next push to `main` completes Gate 4 and Gate 5 + Gate 6 execute (not skipped);
      the run URL is recorded in the evidence.
- [ ] AC-4: Gate 6 results triaged: green, or every failure has its own linked issue.
- [ ] AC-5: An evidence record per EVIDENCE-STANDARD (exact commands + captured output, local
      and CI) is attached to the fix PR.

## Verification

~~~bash
# Local (Docker host), CI-parity env:
STRIPE_WEBHOOK_SECRET=whsec_test_ci_secret CONEKTA_WEBHOOK_SECRET=whsec_conekta_ci_secret \
  npx vitest run tests/integration/webhooks.test.ts

# Full gate locally:
bash scripts/verify.sh

# CI: all six gates must complete on the fix branch/PR
gh run watch
~~~

## Dependencies & Related

- **Blocks**: honest verification closure for ISS-104 / ISS-105 (their ACs cite E2E passes) and
  everything in EPIC-011 that relies on green CI signal.
- **Related**: PR #23 review finding B1 (masked by this outage);
  `docs/planning/VERIFICATION-DEBT.md`; ISS-118 (the release gate presumes a working
  verification pipeline).
- **Note**: root cause was identified statically on 2026-12-03 (CI annotations + code
  inspection). Scope step 1 exists to confirm it empirically before the fix.

## Security Considerations

- The fix must not disable, bypass, or loosen `verifyWebhookSignature`, nor the handler's
  fail-closed 400 path — the 400 is correct behavior for a bad signature.
- Fixture secrets (`whsec_default_dev_secret`, `key_default_dev_secret`) are dev-only values;
  never commit real provider secrets to `ci.yml`, tests, or docs.

## Completion Checklist

- [ ] Repro confirmed (CI-parity env fails; dev env passes)
- [ ] Fix implemented (chosen option + rationale recorded in the PR)
- [ ] AC-1..AC-5 evidenced per EVIDENCE-STANDARD
- [ ] Gate 6 triaged; distinct failures split into separate issues
- [ ] `VERIFICATION-DEBT.md` updated
- [ ] Status → Done with evidence, or Blocked with the reason documented