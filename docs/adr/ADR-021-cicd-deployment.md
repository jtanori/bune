# ADR-021: CI/CD and Deployment Strategy

- **Status:** Accepted
- **Context:** Automated release gates are needed to prevent broken code from deploying. The
  production target is Vercel with Neon PostgreSQL. The repository also needs a deterministic,
  auditable path from a merged commit to a production release without operating a separate
  staging tier.
- **Decision:** GitHub Actions running static checks, unit tests, integration tests against
  ephemeral PostgreSQL, and build validation. Pull requests are blocked until all automated
  gates and security scans pass.

## Single-environment production promotion

Added 2026-12-04 with ISS-128. This section extends the original decision; it does not replace
the six verification gates.

1. **No staging tier for v1.** Local development and CI use ephemeral Docker services.
   Production is the only deployed environment. A staging tier, canary rollout, and per-PR
   preview database are deferred until production has a stable release history.
2. **Tag-driven, exact-SHA releases.** Production deploys only from a `v*` tag/release or a
   manual dispatch of a tag/SHA that is reachable from `main`. A plain push to `main` does not
   deploy. The release asserts that CI passed for the exact SHA being promoted.
3. **Vercel Git auto-deploy is disabled for the production project.** The release workflow is
   the sole production deploy path. Preview deployments are out of scope for v1 and must never
   receive production secrets or the production database URL.
4. **Vercel API deployment.** The release workflow creates a deployment for the exact SHA
   through the Vercel API, polls until the deployment is ready, and records the deployment ID.
   Runtime environment variables live in Vercel. GitHub holds only the project-scoped deploy
   token, the direct migration URL, and the backup credentials in a protected `production`
   environment; production secrets are not pulled onto generic runners.
5. **Preflight before migration.** Environment contract, security smoke, schema drift,
   migration phase/destructive checks, legal compliance, and verification debt run before any
   migration. ISS-126 pre-backup preflight may defer only an entirely absent
   legal schema when a reachable direct DB and readable, matching journal prefix
   prove 0007 expand still pending. It never defers an outage, ambiguous journal,
   partially/already-migrated broken schema or live readiness failure. The strict
   post-migration/seed legal gate must pass before deploy; no out-of-band manual
   provisioning is an alternative to backup-before-expand. The applied-migration
   completeness check runs after migration, not before.
6. **Backup, then expand.** A Neon branch or verified dump is created before migration. Only
   expand-phase migrations run in the release. Contract migrations run in a separate workflow
   after the code that stopped reading the legacy fields is live, with a maintenance window and
   owner approval.
7. **Post-deploy smoke and conservative rollback.** Smoke covers liveness and readiness, home
   and legal pages, the admin redirect, cron authentication, security headers, and the applied
   migration count. Code rollback is allowed only for schema-compatible releases and never for
   a database outage or an applied contract migration.
8. **Release evidence.** Every release writes a JSON and Markdown record containing the SHA,
   CI run, audit result, migration journal hash, backup ID, deployment ID, smoke results, and
   rollback status, and uploads it as a workflow artifact.

## Consequences

- Production is the first environment to execute a migration. That risk is bounded by CI
  migration rehearsal, additive/expand migrations, a mandatory backup, advisory locking, and a
  separate contract workflow; breaking changes use maintenance mode.
- A failed deploy can be rolled back only while the database schema remains backward
  compatible. Contract migrations are forward-only and recover through a backup restore.
- Staging, canary rollout, preview databases, and an automated maintenance toggle remain
  future work, not hidden requirements of this decision.
- Pull requests remain blocked until all automated gates and security scans pass.

## References

- `docs/adr/ADR-003-database-access-orm.md`
- `docs/adr/ADR-029-database-migration-workflow.md`
- `docs/adr/ADR-032-legal-data-model-owner-governance.md`
- `docs/planning/issues/ISS-118-production-readiness-release-gate.md`
- `docs/planning/issues/ISS-123-neon-vercel-database-and-migration-safety.md`
- `docs/planning/issues/ISS-124-owner-role-governance-and-bootstrap.md`
- `docs/planning/issues/ISS-128-production-promotion-and-migration-execution.md`
