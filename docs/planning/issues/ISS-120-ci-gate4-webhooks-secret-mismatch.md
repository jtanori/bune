# ISS-120: Fix CI Gate 4 — webhook route tests fail under CI webhook secrets, blocking Gates 5-6 repo-wide

- **Status**: Done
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
   `CONEKTA_WEBHOOK_SECRET: whsec_conekta_ci_secret` (`.github/workflows/ci.yml:20-22`).
   The Stripe adapter reads `STRIPE_WEBHOOK_SECRET`, so in CI the Stripe route test hits a
   signing/verification mismatch → `verifyWebhookSignature` fails → the handler's
   fail-closed catch returns **400** (`route.ts:23-26`) — the observed `webhooks.test.ts:84`
   failure. The Conekta adapter reads `CONEKTA_SECRET_KEY` — a variable CI never sets — so
   its fixture passes in CI via the dev-default fallback, accidentally rather than by
   design (see Related finding below).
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
tests are the outliers. `tests/integration/payments.test.ts` (already on `main`) likewise
passes `secret` explicitly at every `processWebhook` call and needs no change.

### Related finding — webhook-secret env var name mismatch (out of scope here; needs its own security issue)

`.env.example:32` documents `CONEKTA_WEBHOOK_SECRET` and `ci.yml:22` sets it, but **nothing
in `src/` reads it**: `src/modules/payments/conekta.ts:40,59` resolves
`process.env.CONEKTA_SECRET_KEY || "key_default_dev_secret"`. A deployment configured per
`.env.example` would verify Conekta webhooks against the public dev-default secret:
legitimately signed webhooks would be rejected, and anyone knowing the default could forge
"valid" signatures. Recommended fix (separate change, separate evidence): make the adapter
read `CONEKTA_WEBHOOK_SECRET` first with `CONEKTA_SECRET_KEY` as a legacy fallback (or the
reverse, per an explicit decision), align `.env.example`/`ci.yml`/docs in the same commit,
and add a production-parity verification case. Must be filed as a dedicated issue — the
Arena sandbox token lacks GitHub issues permission to file it.

**Update 2026-12-03**: filed as **ISS-122**
(`docs/planning/issues/ISS-122-conekta-webhook-secret-env-mismatch.md`); the recommended
fix is implemented there (adapter line refs have since moved to `conekta.ts:44,63` after
PR #23, then to `resolveWebhookSecret()`). GitHub issue filing still pending (maintainer).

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

- [x] AC-1: With CI-parity env (`STRIPE_WEBHOOK_SECRET=whsec_test_ci_secret`,
      `CONEKTA_WEBHOOK_SECRET=whsec_conekta_ci_secret`, live Postgres),
      `npx vitest run tests/integration/webhooks.test.ts` passes for both provider route tests.
      — **Evidence 2026-12-03**: CI run [47057686332](https://github.com/jtanori/com/actions/runs/47057686332)
      (PR #27 head `468b897`), Gate 4 green with live containers + ci.yml env.
- [x] AC-2: No assertion was weakened, no signature verification relaxed, and no real secrets
      were committed (fixtures remain dev-only values). — Diff confined to
      `tests/integration/webhooks.test.ts` (stubs + shared constants) and issue docs; handler
      and adapter code untouched.
- [x] AC-3: The next push to `main` completes Gate 4 and Gate 5 + Gate 6 execute (not skipped);
      the run URL is recorded in the evidence. — Push-to-main run after the #27 merge:
      [47060446286](https://github.com/jtanori/com/actions/runs/47060446286) (`bd66513`):
      **Gates 1-5 success** (Gate 4 green on `main` for the first time; Gates 5+6 executed,
      not skipped), Gate 6 failure = the ISS-121 seed specs (remedy verified separately on
      PR #28, run [47060500549](https://github.com/jtanori/com/actions/runs/47060500549):
      all six gates ✓).
- [x] AC-4: Gate 6 results triaged: green, or every failure has its own linked issue.
      **Triaged 2026-12-03**: first-ever Gate 6 run = 5 passed / 3 failed / 1 skipped (skip is
      by design: `theme-override.spec.ts` requires `THEME_PACKS`). All 3 failures
      (`admin.spec.ts:4`, `admin-inventory.spec.ts:4`, `auth.spec.ts:4` — `waitForURL`
      timeouts on login) share **one root cause**: `scripts/seed.ts` never persists the
      password hashes it computes and never seeds `customer@example.com`. Filed as
      **ISS-121** (`docs/planning/issues/ISS-121-seed-users-missing-password-hashes.md`).
      Fix verified: PR #28 run [47060500549](https://github.com/jtanori/com/actions/runs/47060500549)
      shows **Gate 6 ✓** (9-test suite, zero failures ⇒ 8 passed / 1 skipped).
      **Closed 2026-12-03**: the ISS-121 GitHub issue was filed —
      [#29](https://github.com/jtanori/com/issues/29) — and Gate 6 has stayed green on
      main since (run [47083900093](https://github.com/jtanori/com/actions/runs/47083900093),
      post-PR-#32, all six gates ✓).
- [x] AC-5: An evidence record per EVIDENCE-STANDARD (exact commands + captured output, local
      and CI) is attached to the fix PR. — PR #27 comment
      (`issuecomment-7371079035`) + ISS-121 triage record above.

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

## Fix record — 2026-12-03 (option A implemented)

Implemented per Scope step 2, option A, entirely within `tests/integration/webhooks.test.ts`:

- Fixture secrets lifted into named constants (`STRIPE_FIXTURE_SECRET`,
  `CONEKTA_FIXTURE_SECRET`) shared by the signing calls and the env stubs — removing the
  fixture-vs-env drift that caused this issue by construction.
- `beforeEach` stubs `STRIPE_WEBHOOK_SECRET`, `CONEKTA_SECRET_KEY`, and
  `CONEKTA_WEBHOOK_SECRET` (the last defensively — the adapter does not read it today; see
  Related finding); `afterEach` calls `vi.unstubAllEnvs()`. Same `vi.stubEnv` pattern
  already used by `tests/unit/payments-outbound.test.ts`.
- No assertion weakened; no signature verification or handler code touched (AC-2 respected).
- Adapter default-params evaluate `process.env` at call time, so per-test stubbing is
  sufficient; no product code changed.

Local checks (Arena sandbox — **no Docker**, integration execution impossible here;
recorded as SKIPPED locally, empirical confirmation deferred to the fix PR's CI run,
which executes Gate 4 with ci.yml-parity env and live containers):

- `npm run typecheck` → PASS (exit 0)
- `npm run lint` → PASS
- `npm run test:unit` → PASS (21 files, 76 tests)

AC-1/AC-3/AC-4/AC-5 remain **unchecked** pending CI evidence; status set to Verification
accordingly. Scope step 1's CI-parity repro confirmation is subsumed by the PR's CI run
(pre-fix behavior is already documented by 100 consecutive red runs + annotations).

## Completion Checklist

- [x] Fix implemented (option A + rationale recorded in the PR)
- [x] Repro confirmed — pre-fix: 100+ consecutive red runs with the identical
      `webhooks.test.ts:84` annotation on `main` and PRs; post-fix: Gate 4 green on
      run 47057686332 with the same ci.yml-parity env and containers
- [x] AC-1, AC-2, AC-3, AC-5 evidenced (see Acceptance Criteria + PR #27 evidence comment)
- [x] AC-4 remaining step: file + link the ISS-121 GitHub issue — filed as
      [#29](https://github.com/jtanori/com/issues/29) (triage done, fix verified
      green on PR #28 run 47060500549)
- [x] Gate 6 triaged — 3 failures, one root cause, filed as ISS-121 (spec committed;
      GitHub issue #29); the ISS-121 fix PR is the closure evidence
- [x] `VERIFICATION-DEBT.md` updated (theme-override E2E never exercised in CI — new row)
- [x] Related Conekta webhook-secret env-var finding filed as its own security issue —
      [#31](https://github.com/jtanori/com/issues/31) (filed 2026-12-03; fix shipped in
      PR #32, merged as `efcbc9a`)
- [x] Status → Done with evidence (this commit): Gate 4 fix evidenced on PR #27
      (evidence comment `issuecomment-7371079035`, run 47057686332); ISS-121 triage
      closed via issue #29 + PR #28; the related security finding is issue #31 (fix
      merged in PR #32); Gate 6 green on main through run 47083900093.

### CI outcome — 2026-12-03 (run [47057686332](https://github.com/jtanori/com/actions/runs/47057686332))

Gates 1-5 **PASS** (first run in observable history to clear Gate 4; Gates 5-6 executed
instead of being skipped). Gate 6 (Playwright E2E) **FAILS** — the first true E2E signal the
repo has had in CI: 5 passed / 3 failed / 1 skipped, all failures login-driven
`waitForURL` timeouts. Triaged to a single root cause in the seed data and filed as
**ISS-121** (see AC-4); the ISS-121 fix PR carries the remedy and its CI run is the
closure evidence for both issues.