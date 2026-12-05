# ISS-129 — Deployment setup tooling and environment promotion

Scope: [#59](https://github.com/jtanori/com/issues/59),
[local specification](../docs/planning/issues/ISS-129-deployment-setup-tooling-and-env-promotion.md).
Base: `main` (merged at `8df2149` before the final CI run).
Working branch: `feat/iss-129-env-tooling`.

**Status: Verified in CI; review/merge pending.** The manifest, promotion script,
parser, guards, committed template, deployment guide, and ADR-030 updates are
complete. Review follow-ups (inline-comment parsing, `--only` selection errors,
and the pooled/direct URL guard) are included. Targeted unit tests pass locally,
and the PR's full CI run passed all required jobs. The PR remains open and is not
merged.

No production value was read, printed, or written. No Vercel or GitHub remote
state was changed.

## Changed files

| Area                   | Files                                                                         |
| ---------------------- | ----------------------------------------------------------------------------- |
| Manifest               | `scripts/deploy/env-manifest.ts`                                              |
| Promotion CLI          | `scripts/deploy/push-env.ts`                                                  |
| Unit tests             | `tests/unit/push-env.test.ts`                                                 |
| Committed template     | `.env.production.example`, `.gitignore`                                       |
| Developer entry points | `package.json`, `.env.example`, `scripts/doctor.sh`                           |
| Deployment guide       | `docs/operations/DEPLOYMENT.md`, `README.md`, `docs/operations/OPERATIONS.md` |
| Tracker                | `docs/planning/epics/EPIC-010-post-baseline-hardening.md`                     |

## Targeted unit tests

Command: `npx vitest run tests/unit/push-env.test.ts`

```text
 RUN  v3.2.7

 ✓ tests/unit/push-env.test.ts (33 tests) 979ms

 Test Files  1 passed (1)
      Tests  33 passed (33)
```

Coverage: dotenv parsing (comments, blanks, quotes, `export`, malformed,
duplicates, unterminated quotes, `=` inside values, unquoted/trailing inline
comments), manifest consistency and mappings, `.env.production.example` parity,
required-key validation per target, `--only`/`--skip` (including never-pushed,
wrong-target and temporary selections), temporary-key gating, existing-key
skip/force, dev-value guards (localhost, S3 dev defaults, CI webhook secrets,
placeholders, pooled/direct Neon URLs), empty-plan reporting, redaction, and
argument parsing.

## `--check` against the committed template

Command: `npx tsx scripts/deploy/push-env.ts --file .env.production.example --check`

```text
env:check .env.production.example → all
note: this file is tracked; writes are refused (check mode only)
DATABASE_URL → missing required value
DATABASE_URL_UNPOOLED → missing required value
APP_URL → missing required value
NEXT_PUBLIC_APP_URL → missing required value
CRON_SECRET → missing required value
S3_ENDPOINT → missing required value
S3_ACCESS_KEY_ID → missing required value
S3_SECRET_ACCESS_KEY → missing required value
S3_BUCKET_NAME → missing required value
SMTP_HOST → missing required value
SMTP_PORT → missing required value
EMAIL_FROM → missing required value
VERCEL_TOKEN → missing required value
VERCEL_ORG_ID → missing required value
VERCEL_PROJECT_ID → missing required value
NEON_API_KEY → missing required value
NEON_PROJECT_ID → missing required value
BACKUP_PASSPHRASE → missing required value
```

Exit code: 1 (`npx tsx scripts/deploy/push-env.ts --file .env.production.example --check;
echo $?`). The committed template intentionally contains empty values. No values
appear in the output.

## Dry-run: Vercel target

Command: `npx tsx scripts/deploy/push-env.ts --file <scratch> --target vercel`
(fake scratch values; not committed)

```text
env:dry-run <scratch> → vercel
DATABASE_URL → vercel:DATABASE_URL (would create)
APP_URL → vercel:APP_URL (would create)
NEXT_PUBLIC_APP_URL → vercel:NEXT_PUBLIC_APP_URL (would create)
CRON_SECRET → vercel:CRON_SECRET (would create)
S3_ENDPOINT → vercel:S3_ENDPOINT (would create)
S3_ACCESS_KEY_ID → vercel:S3_ACCESS_KEY_ID (would create)
S3_SECRET_ACCESS_KEY → vercel:S3_SECRET_ACCESS_KEY (would create)
S3_BUCKET_NAME → vercel:S3_BUCKET_NAME (would create)
SMTP_HOST → vercel:SMTP_HOST (would create)
SMTP_PORT → vercel:SMTP_PORT (would create)
EMAIL_FROM → vercel:EMAIL_FROM (would create)
```

## Dry-run: GitHub target

Command: `npx tsx scripts/deploy/push-env.ts --file <scratch> --target github`

```text
env:dry-run <scratch> → github
DATABASE_URL_UNPOOLED → github:PROD_DATABASE_URL (would create)
DATABASE_URL_UNPOOLED → github:PROD_DATABASE_URL_UNPOOLED (would create)
APP_URL → github:PROD_APP_URL (would create)
NEXT_PUBLIC_APP_URL → github:PROD_NEXT_PUBLIC_APP_URL (would create)
CRON_SECRET → github:PROD_CRON_SECRET (would create)
S3_ENDPOINT → github:PROD_S3_ENDPOINT (would create)
S3_ACCESS_KEY_ID → github:PROD_S3_ACCESS_KEY_ID (would create)
S3_SECRET_ACCESS_KEY → github:PROD_S3_SECRET_ACCESS_KEY (would create)
S3_BUCKET_NAME → github:PROD_S3_BUCKET_NAME (would create)
SMTP_HOST → github:PROD_SMTP_HOST (would create)
SMTP_PORT → github:PROD_SMTP_PORT (would create)
VERCEL_TOKEN → github:VERCEL_TOKEN (would create)
VERCEL_ORG_ID → github:VERCEL_ORG_ID (would create)
VERCEL_PROJECT_ID → github:VERCEL_PROJECT_ID (would create)
NEON_API_KEY → github:NEON_API_KEY (would create)
NEON_PROJECT_ID → github:NEON_PROJECT_ID (would create)
BACKUP_PASSPHRASE → github:BACKUP_PASSPHRASE (would create)
```

Dry-run is a local plan; `--apply` performs the create/skip decision against the
real stores. The GitHub-only credentials are not listed for the Vercel target,
and the Vercel-only pooled URL is not listed for GitHub.

## File ignore/track status

```text
$ git check-ignore -v .env.production.example
.gitignore:17:!.env.production.example	.env.production.example

$ git check-ignore -v .env.production
.gitignore:15:.env.*	.env.production
```

`.env.production.example` is the only committed env template; the real
`.env.production` is ignored and the script refuses to `--apply` a tracked file.

## CI evidence

- PR: [#73](https://github.com/jtanori/com/pull/73)
- Code head: `b06e3d4e6e84e5afabe5b3c1b2579ccb9357db72`
- Evidence run: [47492974009](https://github.com/jtanori/com/actions/runs/47492974009)

| Check                                                       | Result       |
| ----------------------------------------------------------- | ------------ |
| Full System Verification (Static, Unit, Integration, Build) | pass (3m43s) |
| Schema drift                                                | pass (28s)   |
| Migration phase                                             | pass (28s)   |
| Migration rehearsal                                         | pass (41s)   |
| GitGuardian Security Checks                                 | pass         |
| Vercel Preview deployment                                   | pass         |
| Vercel Preview Comments                                     | pass         |

The full-gate run includes the updated unit file; no local infra was needed for
this change. The head also merges `main` at `8df2149` (PR #72) before the run.
This report commit is docs/evidence-only and is covered by the PR's current
check suite.

## Not executed

- Live Vercel REST writes and GitHub secret writes were not executed; they require
  the production-scoped credentials and would change remote state. The code paths
  were reviewed, and the prerequisite/validation logic is unit-covered.
- No production value was read, printed, or written.
