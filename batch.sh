#!/usr/bin/env bash
set -euo pipefail
mkdir -p docs/planning/issues

cat <<'EOF' > docs/planning/issues/ISS-118-production-readiness-release-gate.md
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

## Acceptance Criteria
- [ ] `release-audit.sh` exits 1 when a BLOCK-severity env var is missing or
      a dev-default/localhost value is present in production config.
- [ ] `release-audit.sh` exits 0 with warnings when only optional
      integrations (LLM, analytics) are absent.
- [ ] Security smoke fails on a seeded `console.log(process.env.*SECRET*)`.
- [ ] Migration safety fails on an unapplied pending migration and on a
      destructive op without an allowlist comment.
- [ ] CI `release` job runs in `environment: production`, reads prod
      secrets, and is the sole deploy path. PRs still run only `verify.sh`.
- [ ] `reports/release-audit.md` lists every check with block/warn status.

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
EOF

echo "ISS-118 written."
echo "  gh issue create --title 'ISS-118: Production-Readiness Release Gate' \\"
echo "    --body-file docs/planning/issues/ISS-118-production-readiness-release-gate.md"