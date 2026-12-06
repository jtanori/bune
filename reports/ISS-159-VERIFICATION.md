# ISS-159 — Backup restore drill and rollback rehearsal

Status: **Review fixes applied; branch restore drill PASS (pre-migration, 0/0); dump/rollback/N-1 pending.**

This change adds the restore entry point, the preview-only rollback rehearsal,
the N-1 compatibility check, the `SEC-C-release-gate` preflight row, and the
quarterly drill runbook. It does **not** execute a real Neon branch restore, a
production dump restore, or a preview rollback; those remain the operator
evidence required by the issue.

## Delivered

| File                                                    | Change                                                                                                                                                                                  |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/deploy/restore.ts`                             | `--from-branch` / `--from-dump`, encrypted-dump decrypt, production-endpoint guard, applied-count/row-count/`/api/ready` verification, dry-run plan, `reports/drills/restore-<date>.md` |
| `scripts/deploy/rollback-drill.ts`                      | Preview-only `rollback.ts --dry-run` + `smoke.ts` rehearsal, production-origin refusal, `reports/drills/rollback-<date>.md`                                                             |
| `scripts/deploy/n1-check.ts`                            | Previous journal must be an exact prefix; added migrations must be `expand`; records `n1` in the release state/evidence                                                                 |
| `scripts/deploy/preflight.ts`                           | `SEC-C-release-gate` row for `RELEASE_GATE_ENABLED`                                                                                                                                     |
| `scripts/deploy/state.ts`, `scripts/deploy/evidence.ts` | Record/render the N-1 result; `RELEASE_STATE_DIR` isolates drill state                                                                                                                  |
| `.github/workflows/release.yml`                         | Passes `RELEASE_GATE_ENABLED` to preflight; runs N-1 after the applied-count check                                                                                                      |
| `docs/operations/OPERATIONS.md`                         | Quarterly cadence, restore/rollback commands, manual release-gate checklist                                                                                                             |
| `docs/guides/DATABASE-MIGRATIONS.md`                    | N-1 and restore-drill notes                                                                                                                                                             |
| `tests/unit/deploy-iss159.test.ts`                      | Restore args/guard/tolerance/report, credential redaction, Neon URI path, N-1 journal comparison, drill binding/revision/isolation                                                      |
| `scripts/drills/drill.ts`                               | `.env.production`-aware wrapper for restore/rollback/N-1; maps `PROD_*`, passes the scratch URL via env, never prints values                                                            |

## Review fixes (2026-12-05)

PR #100 review findings addressed:

1. Production guard fails closed for execution without a valid production
   identity; pooled/direct Neon endpoints canonicalize to the same endpoint.
2. `pg_restore` credentials travel via `PG*` env, not argv; subprocess errors are
   redacted before logging.
3. Neon connection URI uses the project-scoped
   `/projects/{project}/connection_uri?branch_id=...` endpoint.
4. An executable restore requires at least one acceptance check; an empty check
   set renders `FAIL`; the baseline shape is validated.
5. The drill binds `--previous-deployment-id` and verifies the preview
   deployment's Vercel metadata commit against the previous tag before smoking it.
6. Drill child state (rollback + smoke) is isolated under
   `reports/drills/state`; real release smoke evidence is never overwritten.

### Second re-review fixes (5f92459)

1. `pg_restore` uses `--dbname` for direct database mode; credentials remain in
   `PG*` env. The subprocess-contract test pins the invocation.
2. Every configured production identity is compared (explicit `PROD_*` first);
   a local `DATABASE_URL` cannot mask a production endpoint. Mixed-config
   regression test added.
3. The drill verifies both the rollback target and preview deployment revisions,
   and requires `--preview-url` to belong to the preview deployment.
4. All test connection strings are credential-free or built dynamically with
   `.example`/`.invalid` hosts; no static database credential remains.

## Drill evidence (2026-12-06)

- `br-orange-field-bd22aow5` (the v0.1.1 backup) exists and is ready.
- It is a **pre-migration** snapshot: `drizzle.__drizzle_migrations` is absent.
  `restore.ts` now treats a missing journal as 0 applied. The branch verify
  passed **0/0**.
- The branch had no compute endpoint (`endpoints: []`); Neon's project-scoped
  connection URI returned 404. A temporary **read-only** endpoint was created,
  the drill ran, and the endpoint was deleted (0 backup endpoints remain).
  `backup.ts` now creates a read-only endpoint with each Neon branch, so future
  backups are directly drillable.
- The dump half was skipped (no `RESTORE_SCRATCH_URL`); the rollback and N-1
  drills still need the next release tag (`v0.1.2`).
- Evidence: [`reports/drills/restore-branch.md`](restore-branch.md).

## Local verification

Per the owner's direction, heavy local verification is delegated to the review
agent because CI is billing-blocked and local resources are constrained. No full
test/lint/build gate was run locally. A preliminary `npx tsc --noEmit` completed
with exit 0 before that direction; treat it as a signal, not the authoritative
gate.

The review agent should run:

```bash
npx vitest run tests/unit/deploy-iss159.test.ts
npx tsc --noEmit
npx eslint scripts/deploy/restore.ts scripts/deploy/rollback-drill.ts \
  scripts/deploy/n1-check.ts scripts/deploy/preflight.ts \
  scripts/deploy/state.ts scripts/deploy/evidence.ts \
  tests/unit/deploy-iss159.test.ts
npx prettier --check scripts/deploy/restore.ts scripts/deploy/rollback-drill.ts \
  scripts/deploy/n1-check.ts tests/unit/deploy-iss159.test.ts \
  docs/operations/OPERATIONS.md docs/guides/DATABASE-MIGRATIONS.md \
  docs/planning/issues/ISS-159-backup-restore-drill-and-rollback-rehearsal.md \
  reports/ISS-159-VERIFICATION.md .github/workflows/release.yml
git diff --check
```

## Not executed

- Real Neon branch attach/restore and encrypted `pg_dump` restore into a scratch
  database (needs production-scoped credentials and a scratch target).
- Preview rollback drill (needs an operator-created preview deployment).
- The live N-1 run against two real release tags (the workflow step is wired;
  CI/operator evidence is pending).
- No production database, secret, deployment, or release state was read or
  changed by this local work.
