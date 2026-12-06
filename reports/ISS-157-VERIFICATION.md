# ISS-157 — LLM cost controls and prompt-injection hardening

Scope: [#78](https://github.com/jtanori/com/issues/78),
[local specification](../docs/planning/issues/ISS-157-llm-cost-controls-and-prompt-injection-hardening.md).
Branch: `arena/8f62b134-com`, based on `main` at `85af9c9`.

**Status: Implemented (unverified end-to-end).** Every acceptance criterion is implemented and
covered by unit tests that run in this sandbox. The integration/E2E half is **not** claimed: this
sandbox has no Docker, PostgreSQL or MinIO, so `tests/integration/*` and the Playwright suite could
not be executed here. The issue stays in **Verification** until that half is green in CI.

No dependency was added. No migration was added. No existing acceptance criterion was weakened —
the two scope substitutions (rate limiter, list primitives) are documented in the issue spec with
the reason.

## Baseline (before any change)

Recorded on `85af9c9` so pre-existing failures could not be mistaken for this work:

| Gate | Command | Result |
|---|---|---|
| Unit | `npx vitest run tests/unit` | 55 files / **427 passed** |
| Types | `npm run typecheck` | 0 errors |
| Lint | `npm run lint` | 0 warnings, 0 errors |

## After

| Gate | Command | Result |
|---|---|---|
| Unit | `npx vitest run tests/unit` | 58 files / **458 passed** (31 new) |
| Types | `npm run typecheck` | 0 errors |
| Lint | `npm run lint` | 0 warnings, 0 errors |
| Build | `npm run build` | exit 0; `/[locale]/admin/llm-costs` and `/[locale]/admin/deliverables` compiled |
| Security smoke | `npx tsx scripts/check-security-smoke.ts` | **passed** (log hygiene, OPENAI boundary, credentials, localhost) |
| Evidence hygiene | `npx tsx scripts/check-evidence-hygiene.ts` | passed |
| Verification debt | `npx tsx scripts/check-verification-debt.ts` | passed |

```text
$ npx vitest run tests/unit
 ✓ tests/unit/ai-deliverables-cost-controls.test.ts (23 tests)
 ✓ tests/unit/ai-deliverables-adapter-costs.test.ts (3 tests)
 ✓ tests/unit/ai-deliverables-handler.test.ts (4 tests)
 Test Files  58 passed (58)
      Tests  458 passed (458)
```

```text
$ npx tsx scripts/check-security-smoke.ts
[PASS] log-hygiene (block): No console output references secrets
[PASS] openai-boundary (block): OPENAI_* env access stays in llm-config.ts
[PASS] committed-credentials (block): No credential files are tracked
[PASS] localhost-config (block): No service URLs in src/config
Security smoke: passed
```

## Changed files

| Area | Files |
|---|---|
| Pure cost/injection logic (new) | `src/modules/ai-deliverables/cost-controls.ts` |
| Worker handler (new) | `src/modules/ai-deliverables/handler.ts` |
| Adapter | `src/modules/ai-deliverables/adapters/openai.ts` (`max_tokens`, `fallbackReason`, secret scrub) |
| Prompts | `src/modules/ai-deliverables/prompts.ts` (delimited data region, directive) |
| Service | `src/modules/ai-deliverables/service.ts` (budget pre-flight, skip record, audit rows, cost metadata, spend summary, enqueue guards) |
| Types / schema | `src/modules/ai-deliverables/types.ts` (500-char note cap, `fallbackReason`) |
| Jobs | `src/modules/jobs/service.ts` (`failJob(..., {terminal})`), `src/modules/jobs/types.ts` (`TerminalJobError`, `isTerminalJobError`), `src/modules/jobs/worker.ts` (job id + terminal errors, feature-agnostic), `src/modules/jobs/register-handlers.ts` (new; keeps ADR-025 intact) |
| Admin UI | `src/app/[locale]/admin/llm-costs/page.tsx` (new), `admin/deliverables/page.tsx`, `admin/layout.tsx` |
| Customer UI | `src/app/[locale]/orders/[orderNumber]/page.tsx`, `src/app/[locale]/account/page.tsx` (fallback badge, skipped rows filtered) |
| Retry guard | `src/app/actions/portal.ts` (refuses to re-enqueue `skipped_budget`) |
| Env contract | `.env.example`, `.env.production.example`, `scripts/deploy/env-manifest.ts`, `scripts/check-env-contract.ts` |
| i18n | `messages/en.json`, `messages/es-MX.json` (key + ICU parity preserved) |
| Docs | `docs/domains/ai-deliverables.md`, `docs/guides/LLM-PROVIDERS.md`, `docs/guides/BACKGROUND-JOBS.md`, `docs/operations/DEPLOYMENT.md`, `docs/architecture/DOMAIN-MAP.md`, `README.md`, ISS-157 spec |
| Tests | `tests/unit/ai-deliverables-cost-controls.test.ts`, `tests/unit/ai-deliverables-adapter-costs.test.ts`, `tests/unit/ai-deliverables-handler.test.ts`, `tests/unit/release-audit-checks.test.ts`, `tests/integration/ai-deliverables.test.ts` (result-shape update) |

## Acceptance criteria → evidence

| AC | Where | Test |
|---|---|---|
| Env contract covers 4 vars; preflight flags enabled-without-budget | `.env.example`, `.env.production.example`, `env-manifest.ts`, `check-env-contract.ts` (`llm-budget`, `llm-order-cap`) | `release-audit-checks.test.ts` |
| Over-budget job never calls the provider, recorded `skipped_budget` | `cost-controls.ts#evaluateBudget`, `service.ts#processGenerationJob`/`recordSkippedBudget`, `handler.ts` (throws `TerminalJobError`), `jobService.failJob({terminal})` | `ai-deliverables-cost-controls.test.ts` (budget decisions), `ai-deliverables-handler.test.ts` (terminal via the generic marker) |
| `max_tokens` on every provider call | `adapters/openai.ts#callProvider` | `ai-deliverables-adapter-costs.test.ts` (asserts `body.max_tokens`) |
| Cost per deliverable + admin aggregation | `service.ts` `metadata.costUsd`, `getLlmSpendSummary`, `admin/llm-costs` | `ai-deliverables-cost-controls.test.ts` (pricing), build (route) |
| One alert per UTC day at threshold | `service.ts#recordDailyCostAlertOnce`, `isCostAlertDue` | `ai-deliverables-cost-controls.test.ts` (threshold math) |
| Notes delimited, capped, injection audited | `cost-controls.ts#assessCustomerNotes`, `prompts.ts`, `types.ts` (500) | `ai-deliverables-cost-controls.test.ts` (4 injection cases, truncation, prompt assertions) |
| Fallback labelled in metadata and UI | `describeGenerator`, `adapters/openai.ts`, order/account/admin pages | `ai-deliverables-adapter-costs.test.ts`, `ai-deliverables-cost-controls.test.ts` |
| Unit tests for budget math, injection wrapping, fallback labelling | the three new unit files | 30 new tests |

## Not verified here (required before Done)

1. `npm run test:integration` against PostgreSQL 16 + MinIO: the `deliverables` queue path, the
   `skipped_budget` insert, `getLlmSpendSummary` aggregation and the UTC-day alert de-duplication
   all execute real SQL and were **not** run.
2. Playwright render of `/[locale]/admin/llm-costs` and of the fallback badge on the order page
   (`tests/e2e/admin-ops.spec.ts` covers the admin shell; the new page has no E2E entry yet).
3. A manual provider smoke with a real key to confirm `max_tokens` is accepted by the chosen
   provider preset.

## Operational notes

- `MODULE_GENERATED_DELIVERABLES=false` remains the default; this work removes the "off by
  default" excuse GLOBAL-AUDIT used, but enabling the module in production still requires the
  integration evidence above.
- The daily budget resets at 00:00 **UTC**; set `LLM_DAILY_TOKEN_BUDGET` before enabling.
- `resend`-style alerting is intentionally deferred to ISS-158; the interim alert is one
  `admin_audit_log` row per day plus a JSON `console.warn`.

## ADR-025 note (optional-module boundary)

Moving the `deliverables` handler registration out of `worker.ts` into
`modules/jobs/register-handlers.ts` keeps the generic queue module free of imports from an
optional feature module. `worker.ts` now only reads the generic `TerminalJobError` marker from
`modules/jobs/types.ts`. Runtime entrypoints (`/api/jobs/process`, the admin drain action) import
`register-handlers` for its side effect; tests that call `aiDeliverablesService` directly are
unaffected. `npm run build` (exit 0) confirms the registration path resolves in the production
bundle.
