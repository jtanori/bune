# ISS-129: Deployment setup tooling and environment promotion (PR A)

- **Issue**: ISS-129
- **Status**: Done — implementation, docs, and full CI gates green in PR #73 (merged at `451198a`)
- **Epic**: `EPIC-010` (post-baseline production hardening)
- **Priority**: P1 — `deployment`, `operations`, `security`
- **Subsystem**: new `scripts/deploy/*`, `package.json`, new `.env.production.example`,
  `.gitignore`, new `docs/operations/DEPLOYMENT.md`, `docs/operations/OPERATIONS.md`,
  `README.md`, `.env.example`, `scripts/doctor.sh`
- **GitHub**: #59 — https://github.com/jtanori/com/issues/59
- **Depends on**: ISS-128 (release workflow contract), ISS-118 (release audit)
- **Blocks**: none; this is the recommended setup path for the first ISS-128 release

## Problem

The production target now has a written release contract (ADR-021, ISS-128), but the
operator still has to configure Neon, Vercel, and two secret stores by hand. That creates
four concrete risks:

| Risk                | Current behavior                                                                  | Consequence                                                                        |
| ------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Secret drift        | Vercel runtime values and GitHub `production` audit values are entered separately | A value can pass the app but fail the audit, or vice versa                         |
| Wrong target        | No single mapping says which key belongs in Vercel, GitHub, or both               | Runtime-only secrets get copied to GitHub; deploy credentials get copied to Vercel |
| Naming drift        | GitHub uses `PROD_*` for some keys and unprefixed names for others                | A missing `PROD_DATABASE_URL_UNPOOLED` is discovered during a release              |
| Onboarding friction | The setup steps live across ADRs and issue specs                                  | A cloned starter cannot be configured reproducibly                                 |

The repo already has a dry-run-first pattern in `scripts/sync-issue-plans.ts`, but nothing
equivalent for environment promotion.

## Scope

### A. Manifest as the single mapping

Add `scripts/deploy/env-manifest.ts` with a typed entry per local key:

```ts
type EnvTarget = "vercel" | "github" | "both";
interface EnvEntry {
  source: string; // key in .env.production
  targets: EnvTarget;
  vercelName?: string; // defaults to source
  githubNames?: string[]; // defaults to [`PROD_${source}`] for "both"
  required?: boolean;
  temporary?: boolean; // only pushed with --include-temp
  secret?: boolean; // GitHub secret (default) vs variable
  note?: string;
}
```

Rules:

1. `DATABASE_URL` is Vercel-only (pooled).
2. `DATABASE_URL_UNPOOLED` maps to GitHub `PROD_DATABASE_URL` **and**
   `PROD_DATABASE_URL_UNPOOLED` (direct).
3. `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `NEON_API_KEY`, and
   `NEON_PROJECT_ID` are GitHub-only and unprefixed.
4. `RESEND_API_KEY`, `EMAIL_FROM`, and `OWNER_SETUP_*` are Vercel-only.
5. Runtime names shared with the audit (`APP_URL`, `CRON_SECRET`, S3, SMTP, payments,
   optional LLM/Sentry/Analytics) map to both, with `PROD_` on the GitHub side.
6. `MAILPIT_URL` and `BETTER_AUTH_*` are marked never.
7. `RELEASE_GATE_ENABLED` is documented as a GitHub **variable**, not sourced from the
   env file.

### B. Push script

Add `scripts/deploy/push-env.ts` and package scripts:

```bash
npm run env:check        -- --file .env.production
npm run env:push:vercel  -- --file .env.production
npm run env:push:github  -- --file .env.production
npm run env:push:all     -- --file .env.production --apply
```

Behavior:

1. Parse `KEY=VALUE` lines; ignore blanks/comments; strip matching single/double quotes.
2. Dry-run by default. Writes require `--apply`.
3. `--apply` creates missing keys and skips existing keys with a warning.
4. `--force` overwrites existing keys.
5. `--target vercel|github|all`, `--only KEY1,KEY2`, `--skip KEY`,
   `--include-temp`.
6. Validate required keys per target; report missing keys and exit non-zero.
7. Block production targets when a value is `localhost`, `127.0.0.1`, or a known dev
   default (for example `commerce`/`commerce-dev` S3 credentials, CI webhook secrets).
8. Refuse to run when the file is tracked by git (`git ls-files --error-unmatch`).
9. Never print values. Print `KEY → target (created|updated|skipped|invalid)`.
10. Vercel path uses the REST API for idempotent bulk writes:
    `GET /v9/projects/{id}/env`, `POST /v10/projects/{id}/env`,
    `PATCH /v9/projects/{id}/env/{envId}`. Target is `production` only.
11. GitHub path shells out to `gh secret set NAME --env production --body ...` and
    `gh variable set` for the release-gate variable.
12. Fail with setup instructions when the `production` environment does not exist.

### C. Committed template

1. Add `.env.production.example` with empty values and section comments for Vercel,
   GitHub migration/audit, deploy credentials, and temporary owner bootstrap.
2. Add `!.env.production.example` to `.gitignore`.
3. Keep `.env.production` ignored and local-only.

### D. Deployment guide

Add `docs/operations/DEPLOYMENT.md` covering:

1. the two secret stores and the reason for duplication;
2. Neon project, region, pooled/direct URLs, and backup API key;
3. Vercel project settings, Node 20, region alignment, disabling automatic Git
   deployments, and keeping Git connected for exact-SHA API deploys;
4. the full Vercel Production env matrix;
5. the GitHub `production` environment, required reviewers, branch/tag policy, secrets,
   and `RELEASE_GATE_ENABLED`;
6. the `.env.production` → push-script workflow;
7. preview isolation;
8. the verification checklist (no main-push deploy, pooled/direct split, no preview leak);
9. first release, owner claim, token removal, and legal activation;
10. troubleshooting.

### E. CLI references

The guide must include, and mark as setup/inspection only where applicable:

```bash
vercel login
vercel link
vercel project ls
vercel env ls production
vercel env add APP_URL production
vercel env rm APP_URL production --yes
vercel env pull .env.vercel.production --environment=production
vercel domains add example.com
vercel inspect <deployment-url>

gh auth status
gh api repos/<owner>/<repo>/environments/production
gh secret set KEY --env production --body "..."
gh secret list --env production
gh variable set RELEASE_GATE_ENABLED --body false
```

The guide must state that `vercel env pull` is local-only, `vercel deploy --prod` is not
the release path, and bulk writes use the script.

## Out of scope

- Executing the release or deploying.
- New providers, a secret-manager dependency, or a secrets SaaS.
- Preview/development environment promotion.
- Reverse-pulling Vercel or GitHub values into the local file.
- Changing the release workflow (ISS-128 owns it).

## Expected behavior

- A new operator fills one `.env.production`, runs `env:check`, then pushes only the
  keys intended for each target.
- Re-running the push is idempotent: existing keys are skipped unless `--force`.
- A missing required key or a dev-default value fails before any write.
- The guide is sufficient to configure Neon, Vercel, and GitHub without reading the
  ADRs first.

## Acceptance criteria

- [x] **ENV2-AC-01**: The manifest is the only place that maps local keys to Vercel and
      GitHub names; `DATABASE_URL_UNPOOLED` maps to both `PROD_DATABASE_URL` and
      `PROD_DATABASE_URL_UNPOOLED`; deploy credentials stay unprefixed.
- [x] **ENV2-AC-02**: The script is dry-run by default; `--apply` creates and skips,
      `--force` overwrites, and no value is ever printed or written to a report.
- [x] **ENV2-AC-03**: Vercel writes are idempotent, scoped to `production`, and use the
      project-scoped token; existing keys are detected by name.
- [x] **ENV2-AC-04**: GitHub writes target the `production` environment; the script
      refuses to run when the environment is missing and supports the release-gate
      variable.
- [x] **ENV2-AC-05**: Required-key validation and production dev-value guards block
      before any write; tests cover localhost, dev S3 credentials, and CI webhook secrets.
- [x] **ENV2-AC-06**: The script refuses a git-tracked env file; `.env.production.example`
      is committed with empty values and `.env.production` remains ignored.
- [x] **ENV2-AC-07**: The parser handles comments, blank lines, quoted values, and
      `export KEY=value`; tests cover each case.
- [x] **ENV2-AC-08**: `docs/operations/DEPLOYMENT.md` covers the full setup, the env
      matrix, CLI references, first release, owner bootstrap, and troubleshooting.
- [x] **ENV2-AC-09**: Unit tests cover the parser, manifest validation, target selection,
      redaction, and guards.
- [x] **ENV2-AC-10**: ADR-030 Doc-Touch Matrix files are updated in the same commit.

## Security considerations

- Production values never appear in logs, reports, artifacts, or test fixtures.
- Vercel tokens are project-scoped; GitHub tokens are environment-scoped.
- The script does not accept a target other than `production` in v1.
- `.env.production` stays gitignored; the example file contains names only.
- The guide warns that preview deployments must never receive production secrets.
- `OWNER_SETUP_TOKEN` is temporary, Vercel-only, and removed after the claim.

## Test requirements

- Unit (`tests/unit/push-env.test.ts`):
  - parser: comments, blanks, quotes, `export`, malformed lines;
  - manifest: `both`/`vercel`/`github`, multi-name GitHub mapping, temporary keys;
  - required-key validation;
  - dev-value guards;
  - redaction (no value in output);
  - `--only`/`--skip` selection.
- Static: the example file keys match the manifest.
- Manual dry-run against a scratch `.env.production` (no real secrets).

## Verification

```bash
npx vitest run tests/unit/push-env.test.ts
npx tsx scripts/deploy/push-env.ts --file .env.production.example --check
git diff --check
npx prettier --check scripts/deploy/*.ts docs/operations/DEPLOYMENT.md \
  .env.production.example package.json
```

## Required evidence

- Unit test output with pass counts.
- Dry-run output for both targets showing key names only.
- A `--check` run showing missing/placeholder handling.
- Confirmation that `.env.production` is ignored and the example is tracked.
- CI run URL with all six gates green.

## Documentation updates (ADR-030)

| File                                                      | Change                                         |
| --------------------------------------------------------- | ---------------------------------------------- |
| `docs/operations/DEPLOYMENT.md`                           | new setup guide                                |
| `docs/operations/OPERATIONS.md`                           | link and trim duplicated release/setup text    |
| `README.md`                                               | deployment setup entry point                   |
| `.env.example`                                            | comments pointing to `.env.production.example` |
| `.env.production.example`                                 | new committed template                         |
| `scripts/doctor.sh`                                       | production env-pointer diagnostic (names only) |
| `docs/planning/epics/EPIC-010-post-baseline-hardening.md` | child issue link                               |

## Execution isolation (ISS-112)

Docs and scripts only. No database or dev server is required. Serialize
`bash scripts/verify.sh` with other agents if run locally.

## Completion checklist

- [x] Manifest and push script implemented
- [x] Unit tests added and passing (33/33 locally)
- [x] `.env.production.example` + `.gitignore` exception
- [x] Deployment guide and CLI references complete
- [x] ADR-030 files updated
- [x] Review follow-ups: inline comments, `--only` selection errors, pooled/direct guard
- [x] Status moved to Verification (CI evidence attached)
- [x] CI run green (all required checks) — [run 47492974009](https://github.com/jtanori/com/actions/runs/47492974009) at code head `b06e3d4`; final head `714576b` [run 47493612414](https://github.com/jtanori/com/actions/runs/47493612414)
- [x] Status moved to Done after PR #73 merged at `451198a`

## Implementation evidence (local)

See [`reports/ISS-129-VERIFICATION.md`](../../../reports/ISS-129-VERIFICATION.md) for the
captured targeted unit-test run, `--check` output, dry-run output for both targets,
the tracked/ignored file confirmation, and the green CI run. No production values
were read, printed, or written.

PR #73 merged at `451198a`; no production value or remote state was changed by
this tooling.

## References

- `docs/adr/ADR-021-cicd-deployment.md`
- `docs/planning/issues/ISS-128-production-promotion-and-migration-execution.md`
- `docs/planning/issues/ISS-118-production-readiness-release-gate.md`
- `docs/operations/OPERATIONS.md`
