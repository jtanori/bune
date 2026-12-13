# Baseline Record (spec 10.3 - preserved before any new work)

Purpose: distinguish pre-existing failures from failures introduced by later
changes. Any new failure must be attributable; any failure recorded here must
not be silently absorbed by later work.

## Bune Lite #27 · before the local fixes after #36 (runner 2026-12-13 UTC)

- `6416e33` plus Bune `main` `c45bd6e`, before the new application/test changes. Only the theme
  token spec conflicted. Kept the draft's pin and pack-free assertions. No upstream PR was applied.
- `./scripts/setup.sh` and `npm run doctor` exited 1. No Docker CLI/daemon, `.env.local`,
  Compose PostgreSQL container or listener on 5434, Mailpit 8026 or MinIO 9002 at initial check.
  No env file created. `npm ci --no-audit --no-fund` installed 496 packages with Node 20.20.2.
- Used [standalone services](../guides/SANDBOX-TOOLCHAINS.md#standalone-test-services-for-presigned-uploads-and-mail-capture):
  disposable PostgreSQL 16.16 on 55434 (migrations, both seeds, legal defaults), Mailpit v1.27.10
  HTTP 8026 and MinIO `RELEASE.2024-10-02T17-50-41Z` on 19002. The stock lifecycle initializer
  failed with `MissingContentMD5` on this older server. Provisioned and read back the same enabled
  one-day `imports/` rule with an explicit Content-MD5 using a separate local client. No repository
  change, stub, or claim that the initializer or elapsed expiration passed here.
- `npm run verify` exited 0, 11:06:21–11:11:25 UTC, nine stages: 1,955 unit, 529 integration,
  production build, 115 default + 16 themed Chromium 158 passes (three pack-specific skips in
  each suite, exercised in the matching mode). Ports 3000/3100, video off. This is the pre-fix
  baseline, not the [new batch's evidence](./BUNE-RETAIL-STOREFRONT-PLAN.md#local-verification-record).

## ISS-190 current-branch baseline (`aed0b68`, 2026-12-09)

- Active branch: `arena/aa07484b-com`, clean at issue start, based on
  `aed0b68356f3550c507ac85bb2e94566c51d34c1`. Node 22.22.3 / npm 10.9.8; Linux
  x86_64. No `.env.local` existed and none was created.
- `npm ci` passes (495 packages). `npm run doctor` exits 1 with the seven
  documented sandbox failures (Docker binary/daemon, `.env.local`, PostgreSQL
  5433, Mailpit 8026, MinIO 9002); nothing in the environment was modified.
- Pre-change static gates: `npm run typecheck` **pass**, `npm run lint` **pass**,
  `npm run catalog:check` pass, `npm run test:unit` **1550 tests / 128 files
  pass**. `npm run audit:design-system -- --error` reports `newErrors=0`
  before and after (the catalog route's two allowlist entries were removed in
  this change, not added).
- Integration/E2E used the sandbox path from
  [SANDBOX-TOOLCHAINS](../guides/SANDBOX-TOOLCHAINS.md): embedded PostgreSQL
  19.0 on port 5433 (not CI's 16), the Mailpit HTTP stub and the s3rver stub,
  and `@sparticuz/chromium` 158.0.8127.0 driven by `playwright.local.config.ts`
  (gitignored). This is not a claim of Docker or CI parity.
- Pre-existing limitation carried forward: the sandbox cannot run
  `bash scripts/verify.sh` end to end (its Playwright config cannot select the
  documented local Chromium fallback and its integration gate expects the
  Compose stack). The individual gates were run separately and are reported
  individually; hosted CI remains the full-gate evidence.
- Measurement fixtures created for the before/after statement counts
  (`iss190tmp-*` products in the local dev database) were deleted after the
  measurement; the database was verified back at 3 products.

## ISS-203 current-branch baseline (`9f61350b`, 2026-12-08)

- Active branch: `arena/55dd4c6c-com`, clean at issue start, based on
  `9f61350b65f7336b6577ce57510ae6e9a3557045`. Node 22.22.3 / npm 10.9.8;
  Linux x86_64. No `.env.local` existed.
- `npm run setup` exits 1 at `docker not found` before modifying the environment.
  `npm run doctor` exits 1 with seven expected sandbox failures: Docker binary/
  daemon, `.env.local`, PostgreSQL container/port 5433, Mailpit 8026, and MinIO 9002. The environment file remained absent and untouched.
- `npm ci` passes (476 packages installed; npm reports 15 existing audit findings:
  12 moderate, 1 high, 2 critical). Before the density E2E test was added,
  `npm run typecheck`, `npm run lint`, `npm run catalog:check`, and the targeted
  surface/admin pagination suite passed (136 tests / 4 files). Existing React
  warnings for `invalid={false}` and submit-only `formAction` are non-fatal.
- Docker-backed local services are unavailable. Followed the sandbox guide for
  integration/browser verification with an isolated embedded PostgreSQL database
  and local Mailpit HTTP / S3-compatible stubs; results and fidelity limits are
  in the [ISS-203 closeout report](./ISS-203-CLOSEOUT-REVIEW.md). No shared or
  production database was used. The full `npm run verify` wrapper was not used
  because its Playwright config cannot select the documented local Chromium
  fallback. The themed override E2E gate was not run locally; PR #154's hosted
  Full System Verification later passed the themed gate (run 48176754887).

## ISS-200 pre-change baseline (`4f1e543`)

- Active branch: `arena/a8fbf90f-com`; clean at the start of the issue, based on
  `4f1e543`. Node 22.22.3 / npm 10.9.8. `npm ci` succeeds (473 packages; npm
  reports 15 existing audit findings: 12 moderate, 1 high, 2 critical).
- `bash scripts/setup.sh` exits 1 immediately (`docker not found`), before
  touching `.env.local`; local infrastructure and the env file are absent.
  `npm run doctor` exits 1 with seven expected Docker/database/Mailpit/MinIO/env
  connectivity failures. No production or remote database is configured.
- `npm run verify` before dependency installation exits at Gate 1 (`tsc: not
found`). After `npm ci`, Gates 1–3 pass: typecheck, lint, **493 unit tests / 62
  files**. Gate 4 is blocked by PostgreSQL refusing connections on localhost:5433
  (`ECONNREFUSED`): **50 failed, 17 passed, 112 skipped / 40 failed and 2 passed
  integration files**. The verifier stops at Gate 4; build and browser gates were
  not reached. This is the pre-existing local infrastructure limitation, not a
  result attributed to ISS-200.
- The baseline run overwrote the tracked `reports/FINAL_RELEASE_REPORT.md` with
  its partial report; that generated change is restored to the committed version
  before implementation. CI with real services remains required for full-gate
  evidence.

## PR #72 merge / deferred-guard planning baseline (`2896416`)

- Documentation-only follow-up authorized by the owner after the posted technical
  re-review: merge PR #72, log production guard details, discuss in a later session.
  Runtime/demo behavior is unchanged; ISS-131 was Backlog at the time and later
  merged into #57 (spec retired per ADR-037). This does not enable or deploy production.
- Fresh setup/doctor/verify were run before editing: setup/doctor exit 1 (Docker
  unavailable; six existing doctor failures); typecheck/lint/**380 unit pass**,
  **157 integration pass / the same eight Mailpit/MinIO failures**. The universal
  command exits 1; the generated tracked release report was captured then restored.
- Logs: `.cache/iss-126/merge/baseline-{setup,doctor,verify}.log` and
  `baseline-report.md`; the same failure cases are durably captured in
  [review evidence](../../reports/ISS-126-REVIEW-LOCAL-EVIDENCE.md).
- Post-edit universal verification repeats typecheck/lint/**380 unit pass** and
  **157 integration pass / eight unchanged infrastructure failures** (exit 1).
  Logs: `.cache/iss-126/merge/verify-final.log` and `verify-final-report.md`.
  Documentation-only scope, relative Markdown links and `git diff --check` pass.
- Fresh read-only PR check confirms all seven checks green at `2896416`, run
  47484959000, OPEN/MERGEABLE. A new documentation commit requires its own green
  CI/GitGuardian before the authorized merge; no previous-head substitution.

## PR #72 review revision baseline (`0d220f8`)

- Prior-head CI is green, but the request-changes review found release-bootstrap,
  recovery/publication, replay, outage and test-isolation gaps; it is not proof
  that those review findings are resolved.
- Fresh `bash scripts/setup.sh` and `npm run doctor` both exit 1. Setup reports
  Docker missing; doctor reports **six** infrastructure/config failures (host PG
  remains reachable, Docker/MinIO/Mailpit and `.env.local` unavailable). No env file
  is overwritten. Logs: `.cache/iss-126/review/baseline-{setup,doctor}.log`.
- Fresh `npm run verify` exits 1: typecheck/lint pass; **371 unit / 50 files pass**;
  **150 integration pass / the same 8 Mailpit/MinIO failures** (7 failed / 32 passed
  files). Generated report was captured then the tracked baseline report restored.
- Review work stays on `arena/e20763fc-com`, PR #72, without production DB,
  secrets, release-variable changes, issue closure or merge. The 403 variable
  lookup leaves `LEGAL_ROUTES_ENABLED` unverified; smoke no longer relies on it.
- Final review local verify: typecheck/lint/**380 unit pass**; **157 integration
  pass / the same eight failures**. Separate build pass; browser **34 pass / one
  theme skip**, separate theme **one pass**; focused **102 pass**. Fresh full-service
  [CI 47484519834](https://github.com/jtanori/com/actions/runs/47484519834) for
  `2467bdb` passed Gates 1–6/6b and migration checks; GitGuardian and all seven PR
  contexts green. Local exceptions are unchanged; production/owner review remains
  separate.
- Current review evidence is tracked separately in
  [ISS-126 review verification](../../reports/ISS-126-REVIEW-VERIFICATION.md).

## ISS-126 implementation baseline (main `88715db`)

- Active branch: `arena/e20763fc-com`; no implementation changes at baseline.
- `npm ci` succeeds (479 packages); existing 17 audit vulnerabilities remain
  outside this issue (12 moderate, 3 high, 2 critical).
- `bash scripts/setup.sh` exits 1 (`docker not found`); `npm run doctor`
  exits 1 with seven missing infrastructure/configuration checks. `.env.local`
  was not created or overwritten.
- Disposable real PostgreSQL 16.11 runs on loopback port 5433; eight migrations,
  core seed and non-clean storefront seed succeed. No production DB is used.
- `bash scripts/verify.sh`: Gates 1–3 pass (340 unit tests / 49 files).
  Gate 4: 121 passes / eight unchanged infrastructure failures in seven files:
  `ai-deliverables`, `deliverables`, `storage`, `worker-route` (MinIO),
  `booking-email` (two), `booking-reminders`, `email` (Mailpit).
  Build and browser gates were not reached; CI must prove them with real services.
- Raw local command logs: `.cache/iss-126/baseline-*.log`; durable capture in
  [ISS-126 local evidence](../../reports/ISS-126-LOCAL-EVIDENCE.md).
- Final local verification: typecheck/lint pass, **371 unit pass**, **150
  integration pass / the same 8 infrastructure failures**. Separate final build
  passes, full browser **33 pass / 1 expected theme skip**, separate theme **1
  pass**. Focused legal/consent suite **59 pass**.
- Full-service [CI 47477328649](https://github.com/jtanori/com/actions/runs/47477328649)
  passed Gates 1–6/6b and migration checks for implementation `ba29eda`; GitGuardian
  green. Local exceptions remain unchanged; owner review/merge still pending.
  See [ISS-126 verification](../../reports/ISS-126-VERIFICATION.md); no production
  verification is inferred from these local results.

## ISS-125 implementation baseline (main `17b3182`)

- Sandbox: Node 22.22.3 / npm 10.9.8; Docker, Mailpit, and MinIO unavailable.
- `npm ci`: succeeds; existing audit reports 17 vulnerabilities (12 moderate,
  3 high, 2 critical). Dependency remediation is not part of ISS-125.
- `bash scripts/setup.sh`: exits 1 (`docker not found`), without creating or
  overwriting `.env.local`. `npm run doctor`: exits 1 with seven missing local
  infrastructure/configuration checks.
- Disposable **real PostgreSQL 16.11** provisioned outside tracked files, bound
  to loopback port 5433. Existing migrations and both non-clean development
  seeders succeed. No remote/production database is used.
- `bash scripts/verify.sh` after both seeders: Gates 1–3 pass (284 unit tests /
  45 files); Gate 4 has 113 passes and eight existing infrastructure failures:
  `ai-deliverables`, `deliverables`, `storage`, `worker-route` (MinIO),
  `booking-email` (two cases), `booking-reminders`, `email` (Mailpit).
  Build and Playwright are not reached by this command. An initial run before
  the storefront seeder additionally failed five `seeded-users` assertions;
  running the required seeder resolved all five.
- CI must still prove all gates with its real Postgres/MinIO/Mailpit services;
  local infrastructure failures must not be hidden or mocked away.

## Environment

- Recorded: 2026-12-01 06:10 UTC
- Node: v22.23.1 / npm: 10.9.8
- Host: Darwin 24.6.0 (x86_64)
- Docker engine: OrbStack
- Stack images: postgres:16-alpine (db), axllent/mailpit:latest (SMTP capture), bitnamilegacy/minio:2025.5.24-debian-12-r5 (S3-compatible storage)
- Local ports: 5433 (db), 1026/8026 (mailpit), 9002/9003 (minio)
- Port remap reason: host port 5432 is owned by another project's running
  container (evidence: reports/baseline/port-conflicts.txt)

## Known infrastructure caveats (recorded honestly)

- MinIO image: upstream registries restricted availability (Docker Hub
  minio/minio pull-denied; quay.io requires auth; Bitnami moved current tags
  to a subscription). The working image is bitnamilegacy/minio pinned by tag -
  a frozen legacy repository with no further updates. Acceptable for LOCAL
  development only. Production uses a real S3-compatible provider; evaluating
  a digest-pinned mirror or alternative is planned (issue INFRA-002).
- Dependency audit at baseline: total=12 low=0 moderate=7 high=3 critical=2
  (details: reports/baseline/npm-audit.json). Deliberately NOT auto-fixed;
  triage and controlled remediation are issue SEC-001 in the development plan.

## Verification state at baseline

- typecheck: PASS
- lint: PASS (next lint prints a deprecation notice; migration to the ESLint
  CLI is tracked for the CI batch)
- unit tests: PASS (1 smoke test)
- integration tests: SKIP - none authored yet (arrive with Batch 02)
- e2e tests: SKIP - Playwright not configured yet
- doctor: all required checks pass (reports/baseline/doctor-after-01r8.txt)
- DATABASE_URL live connection test: PASS - live connection via the app DATABASE_URL (expect db=commerce, user=commerce)
- latest verify report: verify-20261130-230848.md
- env state before/after 01R8: reports/baseline/env-before-01r8.txt,
  reports/baseline/env-after-01r8.txt

## Incident log (what went wrong and how it was caught)

1. Batch 01R2 edited .env.local with a perl substitution whose pattern
   contained an unescaped @ (perl array interpolation). The pattern matched
   nothing, the file was silently left unchanged, and the script printed a
   success message without re-reading the file - an assertion without
   evidence. Symptom: doctor reported "DATABASE_URL is custom" while the URL
   still pointed at localhost:5432, another project's postgres. Caught by
   evidence review of the 01R7 output. Fixed in Batch 01R8 via awk line
   rewrite plus post-edit verification plus a live connection test through
   the app's actual DATABASE_URL. doctor now FAILs (not skips) when the URL
   points at localhost:5432. setup.sh now refuses to migrate any database
   other than the local compose default.
2. setup.sh advertised stale service ports (8025/9001) after the port remap;
   corrected to 8026/9003.
3. Registry availability changes required several image attempts; resolved
   with the pinned bitnamilegacy image (see caveats above).

## Batch 02-03 gate results (recorded 2026-12-01 00:01 UTC)

- db:migrate: initially FAILED - PostgresError 42601 "cannot insert multiple commands
  into a prepared statement". Cause: the 18 CREATE TABLE statements were sent as one
  prepared statement (postgres.js defaults to prepare=true). Fixed by executing the DDL
  via sql.unsafe(CORE_SCHEMA_SQL, [], { prepare: false }). Evidence: 18 tables present
  in schema public; a second run exits 0 with 18 "already exists, skipping" NOTICEs.
- db:seed: PASS
- typecheck: initially FAILED (6 x TS2339, type 'never', identity/service.ts). Cause:
  sessionsRelations was missing, so `with: { user: true }` had no relation to resolve.
  Fixed by adding sessionsRelations. Now PASS.
- lint: PASS
- unit tests: PASS (1)
- integration tests: initially 2 failed - "Cannot read properties of undefined (reading
  'referencedTable')", same missing-relation cause. Now PASS (9/9).
- verify.sh: PASS (passed=4 failed=0 skipped=1; e2e skip expected until Batch 13).
  Report: reports/verify-20261201-000150.md
- The failed first run aborted at step 11 (set -euo pipefail), so no gate had executed
  before this record - nothing above is inherited state.
- Known drift, not fixed (follow-up): schema.ts declares ~16 named indexes the
  hand-written DDL never creates (users shows only users_email_key, users_pkey), and
  drizzle/0000_core_schema.sql (now `drizzle/0000_nervous_sally_floyd.sql`) is still a `SELECT 1;` placeholder.

## Batch 03-04 gate results (recorded 2026-12-01 00:47 UTC)

- db:migrate: initially FAILED - PostgresError 42703 `column "guest_session_id" does not exist`
  (indexcmds.c, ComputeIndexAttrs). Cause: batch-03-04 rewrote `migrate.ts` with a redesigned
  schema (UUID PKs, renamed columns, `guest_session_id`, `jobs.queue`) behind
  `CREATE TABLE IF NOT EXISTS`, so the existing batch-02-03 tables were never altered. The
  redesign had also not been propagated to `schema.ts`, `seed.ts`, or the identity module.
- Resolution: `schema.ts` rewritten to the new shape; `migrate.ts` replaced with the journaled
  drizzle migrator; `drizzle/0000_*.sql` generated by `drizzle-kit`; dev Postgres volume reset
  (destructive, dev-only, user-approved); seed rewritten; identity DTO/registration and the
  02-03 tests aligned. Recorded as ADR-029.
- Evidence: 16 tables in schema public; `drizzle.__drizzle_migrations` = 1; second migrate and
  second seed both exit 0 (idempotent). carts has `guest_session_id` and `idx_carts_guest`.
- typecheck: PASS (was: isArchived / priceInCents / availableStock / missing runSeeds)
- lint: PASS
- unit tests: PASS (6)
- integration tests: PASS (18 across 6 files: db, auth, catalog, inventory, cart, checkout)
- verify.sh: PASS passed=4 failed=0 skipped=1 (e2e skip expected until Batch 13).
  Report: reports/verify-20261201-004729.md
- Known follow-up: `users.name` was removed by the redesign (users are email+role only) - any
  UI that expects a display name must be adjusted when it arrives. batch-03-04.sh now emits the
  migrator instead of DDL, but its other heredocs still emit the pre-fix module/test sources;
  treat that script as consumed rather than re-runnable until they are synced.
- Dev data residue: integration runs create a `test-running-shoes-*` product each time; reset
  the volume for a pristine seed when needed.

## Open items (honest)

- No migrations or seeds exist yet (Batch 02).
- MinIO bucket existence unverified (arrives with the storage adapter batch).
- The dev server must be restarted to load the corrected .env.local; then
  curl http://localhost:3000/api/ready must report database ok.
- Docker volume cleanup (837 MB in 22 unused volumes belonging to other
  projects) is user-directed and deliberately not automated (destructive).

## ISS-201 pre-change baseline (`783366e`)

- Active branch `arena/0f483215-com`, clean at `783366e` (merge of PR #122 / ISS-200). Node
  22.22.3 / npm 10.9.8; `npm ci` installs 473 packages. Docker is unavailable in this sandbox, so
  `bash scripts/setup.sh` / `npm run doctor` are not run; no database, Mailpit, or MinIO is present.
- Before any edit: `npm run typecheck` PASS, `npm run lint` PASS (0 warnings), `npm run test:unit`
  PASS — **72 files / 868 tests** in 3.96 s.
- `npm run catalog:check` PASS against the pre-atom manifest.
- `npm run format:check` fails repo-wide (405 files) **before** this change; unrelated pre-existing
  drift, not introduced here. `lint` is the enforced style gate, and the repository only formats
  changed files.
- Gate 4 (integration), Gate 5 (build), and Gate 6 (Playwright) are not runnable locally without
  the Docker services; they remain CI's evidence. This is the same limitation recorded for ISS-200.

## ISS-144 pre-benchmark baseline (`8f83de4`)

- Active branch: `arena/9f4cb7cd-com`, clean at start, based on the merged PR #143 commit
  `8f83de44ee79fbbc528ed08105d689078b587e0d`. Node 22.22.3 / npm 10.9.8; Linux x86_64,
  2 vCPU, 3.8 GiB RAM, 20 GiB filesystem. No Docker executable or database/service listener
  was present; `.env.local` is absent.
- `npm run setup` exits 1 at `docker not found`, before creating `.env.local`; the file remains absent.
  `npm run doctor` exits 1 with 7 expected local infrastructure/configuration failures: Docker,
  daemon, `.env.local`, PostgreSQL container/host port 5433, Mailpit 8026, and MinIO 9002.
- `npm ci` passes (476 packages installed; npm reports 15 existing audit findings: 12 moderate,
  1 high, 2 critical). Baseline `npm run test:unit` passes **93 files / 1,271 tests**;
  `npm run typecheck`, `npm run lint`, and `npm run catalog:check` pass. The existing React
  warnings (`invalid` non-boolean DOM prop and submit-only `formAction`) remain non-fatal.
- `npm run verify` was not run: `scripts/verify.sh` truncates the existing tracked
  `reports/FINAL_RELEASE_REPORT.md` at startup. The existing report was preserved. This is a
  baseline safety limitation, not an implementation test result; hosted CI remains required.
- PR #141 was merged into main at `0281c42`, so its admin pagination correctness changes are
  present. Current route page size is 25 with a maximum accepted page of 1,000,000 (offset
  24,999,975). The app schema has no composite `(created_at, id)` ordering index for the product,
  order, job, or deliverable admin list queries; existing indexes cover other access paths.
- At the baseline checkpoint, no benchmark database or seed data had yet been applied. The
  subsequent disposable PostgreSQL 19.0.0-beta.20 runs used loopback port 5543 and a dedicated
  `iss144_bench` database. The initial UI-route run measured 14 paginated shapes plus the queue
  summary; a follow-up, after the owner expanded #144, measured 9 staff/admin API offset shapes
  and 2 collaborator base-load queries. The follow-up's prior `/tmp` cluster was not present in
  the continuation workspace, so it used a newly initialized disposable cluster and deterministic
  reseed before the API-only image/assignment extension. Reproducible commands, assumptions,
  measurements, and limitations are recorded in `reports/ISS-144-PG19-EXPLORATORY-BENCHMARK.md`.
  The API raw plans and data remain under `/tmp`, not Git. The synthetic cardinalities are not a
  production profile; no latency/work budget has been agreed, and PostgreSQL 19 results are not
  target PostgreSQL 16 evidence.

## Deferred dependency advisories (2026-12-09)

ISS-160 resolved the **production** high/critical advisories: Next 16.5.1 ships the fixed PostCSS,
next-intl 4.17.1 fixes the open redirect, and zod/drizzle-orm were already at their fixed versions.
`.github/audit-allowlist.json` is empty and `npm audit --omit=dev` reports no vulnerabilities.
The findings below are **development-only** and therefore outside the production gate; they are
recorded here instead of being silently ignored.

| Advisory | Package | Severity | Assessment | Owner | Review by |
| --- | --- | --- | --- | --- | --- |
| GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr | tinypool (via vitest) | critical | Prototype-pollution gadgets in worker options; the test runner executes only first-party test code in CI, not production traffic. Not reachable at runtime. | Vitest 5 upgrade (Dependabot PR #94) | 2026-12-31 |
| GHSA-82fw-gwwq-j7x9 | vitest | critical | Path traversal / arbitrary file read via a mocked redirect; affects the test runner only. | Vitest 5 upgrade (Dependabot PR #94) | 2026-12-31 |

The full (including-dev) audit also retains moderate findings in ESLint 8 and the drizzle-kit/esbuild
toolchain. ESLint 9 with `eslint-config-next` 16 is deliberately deferred because it introduces
existing React rule violations that need their own fix (ADR-040); it is not a production concern.
Review or upgrade these before the stated date, or record a new dated allowance with its issue.
