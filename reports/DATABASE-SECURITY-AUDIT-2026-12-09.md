# Database security audit — 2026-12-09

**Verdict: Not ready for production.** This is a repository and disposable-database
assessment, not a production database, hosting-provider, network or penetration
assessment. The authorization and credential-handling findings below require
remediation and verification before launch. No production or shared database,
provider secrets, or customer data were accessed. Severity reflects the impact
and confidence of the observed behavior, not proof of real-world exploitation.

## Scope and method

Reviewed the canonical Drizzle schema and journaled migrations, runtime and
migration connection setup, selected customer/guest/staff authorization paths,
session handling, SQL construction, error handling and logging, backup and
restore scripts, and release checks. Searched application and scripts for raw
SQL and policy/role DDL; this was not an exhaustive manual review of every
endpoint or dependency. Examined targeted existing security tests and ran the
checks listed below. Production settings, grants, ownership, active roles,
network access, log exposure, database contents and deployment configuration
remain **unknown**. The incomplete RLS prototype and its threat-model choice are
recorded separately in [ISS-156-RLS-ASSESSMENT.md](ISS-156-RLS-ASSESSMENT.md).

## Findings

### DBSEC-01 — Critical: deliverable download action lacks ownership proof

- **Evidence:** `src/app/actions/deliverables.ts:16-60` loads by deliverable ID;
  for an unauthenticated caller it only checks that the related order exists,
  then issues a one-hour presigned URL. For a signed-in non-staff caller the
  ownership check is skipped when `deliverable.userId` is null. The order page
  checks a signed order-proof cookie, but the server action independently accepts
  its own input and does not check that proof. Deliverable IDs are UUIDs, so a
  caller needs a valid ID; possession of that identifier is not authorization.
- **Verification:** a temporary local Vitest harness with synthetic rows and a
  mocked storage signer exercised the actual action: both an anonymous caller
  with an existing order and an unrelated signed-in customer with a null-user
  deliverable received the synthetic signed URL. This verifies control flow,
  not a live network or object-store exploit.
- **Required:** authorize every download using a server-derived actor, order
  ownership and a verified order-bound guest proof; account for legacy null-user
  records. Return indistinguishable denials, prevent raw error disclosure, and
  add direct-action and API tests covering guest, wrong proof, other customer,
  collaborator, staff, deleted order, and expiry. Reassess issued presigned URL
  TTL and logging. This must be fixed independently of RLS.

### DBSEC-02 — High: backup fallback exposes a database URL to subprocess arguments and errors

- **Evidence:** `scripts/deploy/backup.ts:90-104` passes the direct database URL
  as a `pg_dump` argument. Arguments may be visible to other processes with
  sufficient host access. The outer catch at `:171-174` logs `error.message`;
  Node's `execFileSync` failure message includes the invoked command and
  arguments. A local synthetic subprocess test confirmed its error message
  included a synthetic password argument. Whether CI masking prevents a
  particular leak is unverified; masking must not be the primary control.
- **Required:** remove credentials from command arguments, use a short-lived
  protected credential mechanism compatible with the runner (for example a
  restricted temporary pgpass file), sanitize subprocess failures and cleanup
  plaintext and credential files. Add regression tests with synthetic secrets
  proving neither arguments nor errors/logs expose them. Review prior release
  logs and rotate affected credentials if exposure is confirmed. The restore
  tool already separates PG connection parameters from arguments, but its own
  operational security still requires review.

### DBSEC-03 — High: generic API error classification can expose SQL and parameters

- **Evidence:** `src/app/api/v1/_lib/http.ts:115-123` returns arbitrary exception
  messages containing `not found`, `forbidden`, or `unauthorized` before its
  production-safe fallback. Drizzle database errors can carry query text and
  parameters. A synthetic `Error` containing `not found` and a synthetic email,
  passed to `toErrorResponse` with `NODE_ENV=production`, returned 404 with the
  entire message. This proves the error-handler path; a reachable database error
  containing such data has not been demonstrated here.
- **Required:** classify only explicit, typed, safe domain errors, never by
  arbitrary exception text; return fixed production messages for unexpected
  exceptions. Test synthetic SQL, credentials, PII and matching keywords.
  `src/app/actions/deliverables.ts:58-60` also returns arbitrary error messages
  and needs the same treatment.

### DBSEC-04 — High: error objects can carry sensitive DB data into logs

- **Evidence:** `src/infrastructure/logging/logger.ts:25-30` serializes an
  `Error`'s message and stack verbatim; key-based redaction does not inspect
  those strings. A synthetic query error containing an email survived `redact`.
  Booking and payment paths log error objects, and migration/seed entry points
  also print caught errors. Actual provider/database errors and log access were
  not inspected.
- **Required:** use safe error codes and sanitized metadata, not raw query text,
  parameters or credential-bearing URLs. Add tests with nested errors and
  synthetic secrets/PII; review log retention, access and incident rotation.

### DBSEC-05 — High: no database row-level backstop on customer tables

- **Evidence:** source and migration search found no application RLS policies.
  After applying the committed migrations to a disposable PostgreSQL 19
  database, all seven issue-targeted tables (`orders`, `order_items`, `bookings`,
  `deliverables`, `carts`, `cart_items`, `sessions`) had both RLS flags false;
  `pg_policies` contained zero public policies. This does **not** establish
  the state of a deployed database. Runtime queries use a shared `db` client,
  and ownership is enforced at application boundaries.
- **Required:** implement and test the chosen defense-in-depth design, including
  guest/session bootstrap and system contexts, safe staged rollout, role and
  grant design, user isolation, write checks and Neon pooled-connection behavior.
  Preserve existing authorization. As demonstrated in the RLS assessment,
  caller-settable context is not protection from arbitrary SQL or a stolen
  shared runtime credential. RLS also does not by itself hide financial columns
  from collaborators.

### DBSEC-06 — High: production role separation and TLS are unverified

- **Evidence:** `src/infrastructure/db/urls.ts:30-48` has separate runtime and
  migration URL resolution, but endpoint separation does not prove distinct
  database principals or least-privilege grants. `client.ts` uses one runtime
  connection pool. `scripts/check-env-contract.ts:100-109` treats the absence of
  `sslmode=require` on a Neon runtime URL as a warning, not a block; it does not
  establish the active server's certificate verification or role permissions.
  No production credentials or provider settings were read.
- **Required:** independently verify runtime is not superuser, table owner,
  `BYPASSRLS`, or a member of privileged migration/system roles; confirm minimal
  grants on tables, sequences, schemas and functions, and restrict credentials,
  network access, rotation and secret delivery. Verify TLS and certificate
  validation for runtime and direct endpoints; make required release checks
  fail closed after the deployment contract is chosen. Record password-free
  evidence. Runtime exceptions for jobs, migrations and bootstrap must be
  explicit and audited.

### DBSEC-07 — Medium: audit trail is not database-enforced append-only

- **Evidence:** `admin_audit_log` is described as append-only in
  `src/infrastructure/db/schema.ts`, but its migration
  `drizzle/0006_owner_governance.sql` defines no append-only trigger; the
  disposable migrated database had no non-internal triggers on the table.
  Effective production grants and external log shipping are unknown. Legal
  version history separately has mutation-blocking triggers in migration 0007.
- **Required:** choose and test a tamper-resistance model (restricted INSERT-only
  app role and separate retention/administration authority, plus independent
  audit export or monitoring). Account for the actor foreign key's `ON DELETE
SET NULL` before imposing immutable-row triggers.

### DBSEC-08 — High operational gate: recovery and privacy evidence incomplete

- **Evidence:** issue [#80](https://github.com/jtanori/com/issues/80) remains
  open for a preview rollback/restore drill; issue
  [#84](https://github.com/jtanori/com/issues/84) tracks export, deletion,
  rectification and retention. The branch/backup and restore code exists, but a
  local code review or `pg_restore --list` does not demonstrate a successful
  production recovery, a recovery time, or legal compliance.
- **Required:** before launch, run an owner-approved restore to a verified
  isolated target, verify data and migration counts, application smoke, RPO/RTO,
  encrypted backup access and rollback behavior; complete and verify the
  data-subject and retention requirements with appropriate legal review.

## Controls observed

- Queries inspected in application code use Drizzle parameter binding; the
  raw-SQL search found `unsafe` in administrative/benchmark scripts, not in
  `src`. This is not a proof that all injection paths are absent.
- Signed session tokens are checked before lookup; active status and role are
  loaded from the database. Existing order API checks and cart handling use
  session ownership or an explicit guest-possession model. These controls do
  not remediate DBSEC-01 or replace database privileges.
- Migration runner uses an advisory lock and timeouts; release workflow includes
  backup and migration gates. Effectiveness in production was not tested.
- `npm audit --omit=dev --audit-level=high`: zero production vulnerabilities
  on the checked lockfile at audit time. This is time-sensitive and does not
  cover dev dependencies; the full install reported 10 moderate and 2 critical
  dev/dependency findings.

## Verification evidence and limits

- `npm run doctor`: failed because Docker, local environment, PostgreSQL,
  Mailpit and MinIO were unavailable; setup stopped before changing env or DB.
- A fresh test-owned PostgreSQL 19 instance on local port 5433 was initialized;
  the `iss156_security_audit` test database alone received the repository
  migrations. Four real-PostgreSQL suites for session signing, session
  revocation, owner governance and the isolated RLS prototype passed: **24
  tests**. PostgreSQL 19 is not CI's PostgreSQL 16 or the Neon pooler.
- Ten selected unit suites covering URLs, pool options, order authorization,
  signed proofs/sessions, permissions, migration safety and release checks:
  **122 tests passed**. The authorization exploit demonstration used mocks and
  is not real storage/provider evidence.
- No full integration, E2E, external pen test, production configuration, backup
  restore or hosted preview verification was performed as part of this audit.
  Audit findings should be fixed and retested in CI and on an authorized
  production-equivalent environment; an independent security review remains
  advisable before launch.

## Release sequence

1. Fix DBSEC-01 through DBSEC-04; retest direct server actions, error handling,
   log redaction and backup subprocess behavior with negative cases.
2. Verify and enforce the production principal/grant/TLS model; implement RLS
   in a rollback-safe sequence and test all guest, customer, staff and job paths.
3. Complete restore/rollback and privacy/retention evidence, and verify network,
   access logging, secrets rotation and actual deployed schema/privileges.
4. Run full CI and authorized real-provider/preview security tests; have an
   accountable reviewer explicitly accept any remaining risk before release.
