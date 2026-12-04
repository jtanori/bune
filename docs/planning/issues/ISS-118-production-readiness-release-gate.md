# ISS-118: Production-Readiness Release Gate

- **Status**: Open
- **Epic**: `EPIC-010` (hardening) — but sequenced last
- **Priority**: P1 (High)
- **Labels**: `ci`, `release`, `security`, `operations`
- **Depends on**: ISS-105 (outbound payment intents) — the audit should
  validate the complete payment path. All other work is already gated.

## Problem
`verify.sh` proves the code works, but nothing proves the deployment is
production-*safe*. A release can ship with a missing webhook secret, a
localhost URL, dev-default MinIO creds, or an unapplied migration. The gap
is a **release gate** distinct from the test gate: PRs stay fast, shipping
is audited.

## Decisions (confirmed)
1. **Trigger**: configurable. Default = push to `main`. Optional = release
   tags. User chooses via workflow config; both paths call the same script.
2. **Secrets source**: GitHub Environment secrets (`production`), scoped to
   the release job only. The audit reads them at release time, never at PR
   time.
3. **Severity model**: per-variable severity. Critical infrastructure
   (database, public URL, webhook/cron secrets, storage credentials) →
   **block**. Optional integrations (LLM, analytics) → **warn**. This maps
   to the existing `isConfigured`/`not_configured` contract (ADR-025).

## Scope

### A. Environment contract validator (`scripts/check-env-contract.ts`)
Validates production env at release time against a severity matrix.

**BLOCK if missing/invalid:**
| Variable | Rule |
|---|---|
| `DATABASE_URL` | present, not localhost compose default |
| `NEXT_PUBLIC_APP_URL` | present, https, no localhost/127.0.0.1 |
| `STRIPE_WEBHOOK_SECRET` | present if Stripe enabled; **no dev default** |
| `CONEKTA_WEBHOOK_SECRET` | present if Conekta enabled; **no dev default** |
| `CRON_SECRET` | present (fail-closed per ISS-110) |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | present, not `commerce`/`commerce-dev` |
| `SMTP_HOST` / Mailpit prod equivalent | present, not `localhost` |

**WARN if missing (optional per ADR-025):**
| Variable | Behavior |
|---|---|
| `LLM_API_KEY` | warn: deliverables degrade to deterministic |
| `LLM_MODEL` / `LLM_BASE_URL` | warn if `LLM_API_KEY` set but these absent (half-configured) |
| Analytics/monitoring keys | warn |

Each check emits `{check, severity: block|warn, status, detail}`. Any
`block` failure → exit 1. Warnings collected into the report, non-fatal.

### B. Security smoke checks (`scripts/check-security-smoke.ts`)
Grep-level, zero dependencies:
- No `console.log`/`console.error` emitting `apiKey|secret|password|totp`
  outside test files (log-hygiene rule, made enforceable).
- No `process.env.OPENAI_*` outside `llm-config.ts` (ISS-108 boundary,
  permanent).
- No committed `.env.local` / credential files in the tree.
- No `localhost|127.0.0.1` in outbound service URLs in production config.

### C. Migration safety (`scripts/check-migration-safety.ts`)
- `drizzle/` journal has no unapplied pending migration.
- No `DROP TABLE`/`TRUNCATE`/`DELETE FROM` in a migration without an
  explicit `// allow-destructive: <reason>` comment.

### D. Orchestrator (`scripts/release-audit.sh`)
~~~bash
scripts/release-audit.sh
  1. bash scripts/verify.sh              # existing 6 gates
  2. node scripts/check-env-contract.ts      # A (needs prod secrets)
  3. node scripts/check-security-smoke.ts    # B
  4. node scripts/check-migration-safety.ts  # C
  → writes reports/release-audit.md, exit 0 only if no BLOCK failures
~~~

### E. CI release job (`.github/workflows/release.yml`)
- Trigger: `push` to `main` **and** `release`/`v*` tags (both call
  `release-audit.sh`; user keeps whichever they want).
- Job runs in `environment: production` so only it reads prod secrets.
- PR workflow (`ci.yml`) stays on `verify.sh` — PR iteration is not slowed.
- The release job is the only job permitted to deploy.

## Out of scope (rejected as overkill)
Pen-testing/ZAP in CI, Lighthouse budgets in CI, `npm audit` blocking,
multi-region DR / load testing, SBOM/signing. Rationale: these are review
or ops concerns, not deterministic code gates; they add false-positive
noise and slow shipping without catching the failures above.

## Current-state audit (2026-12-03, main @ 495a061)

- `scripts/verify.sh` exists and is the six-gate PR gate (typecheck, lint, unit, integration,
  build, Playwright) — the release gate **adds** an audit layer, it does not replace it.
- No `.github/workflows/release.yml` exists yet; `ci.yml` runs on PRs + main with container
  services (Postgres/MinIO/Mailpit) — the release job must be separate and the only deploy path.
- Dependency status: ISS-105 (outbound payment intents) is **Done** (spec + PR #34, client
  half, run 47086218425); GitHub #6 closure is pending (body sync + close — see the ISS-105
  spec's closure plan). The env-contract validator therefore audits a payment path that is
  code-complete; the live-provider hand-off remains credential-gated ops debt, exactly the
  class this gate exists to catch at release time.
- `docs/planning/VERIFICATION-DEBT.md`: the ISS-121 AC-2 row was paid off 2026-12-03 (local
  real-DB re-seed evidence) — this gate no longer needs to absorb that debt, but the
  "file must be empty before the final release gate" rule now applies to its remaining rows.
- Secret surface to audit is current: `STRIPE_WEBHOOK_SECRET`, `CONEKTA_WEBHOOK_SECRET`
  (ISS-120/122 fixed the env-var contract), `CRON_SECRET` (ISS-110 fail-closed), S3 dev
  defaults (`commerce`/`commerce-dev`), Mailpit `localhost` SMTP, `DATABASE_URL` compose
  default, `NEXT_PUBLIC_APP_URL`.

## Acceptance Criteria (stable IDs)
- [ ] **REL-AC-01**: `release-audit.sh` exits 1 when a BLOCK-severity env var is missing or
      a dev-default/localhost value is present in production config.
- [ ] **REL-AC-02**: `release-audit.sh` exits 0 with warnings when only optional
      integrations (LLM, analytics) are absent.
- [ ] **REL-AC-03**: Security smoke fails on a seeded `console.log(process.env.*SECRET*)`
      (fixture-based negative test, not a manual grep).
- [ ] **REL-AC-04**: Migration safety fails on an unapplied pending migration and on a
      destructive op without an allowlist comment (both negative paths fixture-tested).
- [ ] **REL-AC-05**: CI `release` job runs in `environment: production`, reads prod
      secrets, and is the sole deploy path. PRs still run only `verify.sh`.
- [ ] **REL-AC-06**: `reports/release-audit.md` lists every check with block/warn status
      and is uploaded as a workflow artifact.

## Verification
~~~bash
# happy path (all prod secrets set in a test env)
bash scripts/release-audit.sh
# negative path
env -u DATABASE_URL bash scripts/release-audit.sh   # must exit 1
npm run typecheck && npm run lint
~~~

## Doc-Touch (ADR-030)
`docs/operations/OPERATIONS.md` (release gate usage, severity matrix),
`docs/security/SECURITY.md` (env contract + log hygiene enforcement),
`.github/workflows/` comment header, README verification section.

## Test requirements

- **Unit** (`tests/unit/release-audit-checks.test.ts`): env-contract severity matrix
  (each BLOCK rule: missing/dev-default/localhost/valid), log-hygiene scanner against seeded
  fixtures (positive + negative), migration-safety parser (pending journal entry, destructive
  op with/without `// allow-destructive:` comment). Pure functions — no network, no secrets.
- **Negative-path integration**: run each checker as a subprocess against fixture env/files
  in a temp dir; assert exit codes (1 for block failures, 0 with warnings).

## Required evidence (per EVIDENCE-STANDARD)

- CI run of the new `release.yml` (or a manually dispatched job) with `reports/release-audit.md`
  artifact attached.
- Captured negative-path outputs: `env -u DATABASE_URL bash scripts/release-audit.sh` → exit 1
  with the failing check named; seeded secret-log fixture → security smoke failure.
- The severity matrix table in `OPERATIONS.md` matching the implemented rules exactly.

## Completion checklist

- [ ] Checkers A/B/C implemented + unit/negative tests green.
- [ ] `release-audit.sh` orchestrator + report writer green on happy and negative paths.
- [ ] `release.yml` in `environment: production`, sole deploy path; PR workflow untouched.
- [ ] Docs + workflow comment headers updated (same commit).
- [ ] Spec flipped to Done with the captured evidence; GitHub #20 synced + closed.
