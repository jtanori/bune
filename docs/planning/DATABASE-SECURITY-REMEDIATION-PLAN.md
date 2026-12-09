# Database security remediation and launch plan

- **Status:** Implementation in progress; acceptance and release gates remain open.
- **Date:** 2026-12-09
- **Source:** [database security audit](../../reports/DATABASE-SECURITY-AUDIT-2026-12-09.md)
- **RLS decision and prototype:** [ISS-156 assessment](../../reports/ISS-156-RLS-ASSESSMENT.md)
- **Release decision:** **No go** until the release gates below have evidence and an accountable owner signs off.

This plan covers every DBSEC finding in the audit, plus the production verification
and independent review needed because the audit did not inspect a production
system. It is a plan, not a claim of security certification, legal compliance,
or production access. The user chose RLS as defense in depth against accidentally
missing ownership predicates, **not** as a guarantee against arbitrary SQL or a
stolen shared runtime credential. Existing application authorization remains
mandatory. Issue #77's broader original threat claims need an explicit tracker
update and owner agreement; do not silently redefine its acceptance criteria.

### Implementation progress (2026-12-09)

- DBSEC-01: shared order-bound download authorization implemented and tested
  with a disposable PostgreSQL database and mocked signer; private storage,
  full-stack E2E, independent review and deployed behavior remain unverified.
- DBSEC-02: dump fallback credential isolation and cleanup implemented and
  unit-tested with mocked executables. Real dump, encryption, interruption,
  restore and artifact-access verification remain open; abrupt termination
  may leave temporary plaintext on the runner.
- DBSEC-03/04: generic versioned API errors, selected typed domain errors,
  booking action errors, structured Error serialization and migration/seed
  failure output hardened. An inventory and remediation of all other response
  and logging boundaries remains open. Image storage, webhooks, worker, job
  failure records, contact notification and LLM fallback boundaries were also
  hardened; historical stored errors have not been remediated.
- Local verification: 1,391 unit tests, typecheck and lint passed. Twelve
  targeted tests passed on disposable PostgreSQL 19, including runtime role
  checks, jobs, webhook processing and the isolated RLS prototype. A separate
  integration run had two storage-dependent failures because MinIO was absent;
  an earlier full verification attempt timed out at integration with the stack down.
  A later full verification reached integration but failed; subsequent fixture
  fixes were verified by a separate full integration run. Mocks and PostgreSQL 19
  do not replace CI PostgreSQL 16 or real providers.
- Further local testing: a generated, staged contract audit migration passed
  schema-drift generation and migration-safety checks on a disposable PostgreSQL
  19 database. Restricted-role audit and preliminary context tests passed.
  The full integration suite on a seeded disposable database passed 292 tests
  and failed 10 storage/email-dependent tests with MinIO and Mailpit absent;
  CI PostgreSQL 16, browser E2E, real providers and hosted checks remain open.
- DBSEC-06: release configuration checks now block missing verified-TLS URL
  settings and identical configured runtime/migration usernames; the protected
  GitHub audit copy now maps to the runtime URL. Static checks do not prove
  actual grants, certificate validation, provider behavior or deployed values.
- A read-only partial runtime role/RLS/audit/TLS inventory tool is available;
  it cannot certify policies, client certificate validation or production.
- DBSEC-05: preliminary fail-closed transaction-local user context is implemented
  and tested on isolated PostgreSQL application tables; it is not wired into
  runtime paths and no application RLS policies have been shipped.
- DBSEC-07: contract migration 0013 stages non-superuser audit guards, tested
  with a restricted role and non-superuser owner; grants, actor attribution,
  retention, export and deployment remain open.
- DBSEC-05–08: no production role, grant, TLS, application RLS, audit-integrity,
  recovery or data-rights acceptance is claimed. #80 and #84 remain deferred
  to pre-production, and release remains no-go pending evidence.

## Working rules

- Treat DBSEC-01–06 as launch blockers. DBSEC-07 and DBSEC-08 are also launch
  gates unless the accountable owner records a specific, time-bounded exception
  with impact and compensating controls; an exception must not be called a fix.
- Do not access production, change credentials, deploy, reset data, run a
  restore, or perform an external penetration test without explicit authorization
  and a verified target. Never post connection strings, passwords, tokens,
  presigned URLs, real customer records or unredacted logs in issue evidence.
- Prefer small, independently reviewed PRs. Each PR has a threat model, tests,
  migration/rollback notes, mandatory ADR-030 docs and a full CI run on its final
  commit. Do not combine an RLS enforcement migration with unrelated fixes.
- Use a disposable real PostgreSQL database and synthetic data for security
  tests; verify the identity of the target before creating, migrating or dropping
  anything. Mocks test control flow only, not database, object storage, provider
  or deployment behavior. Run the standard CI stack and authorized provider
  preview tests separately.
- Follow ADR-029: `schema.ts` is canonical; commit generated migration and
  journal/snapshot updates where applicable, classify migrations, and run the
  drift and migration-safety gates. **RLS activation can break old code even if
  labelled expand**: demonstrate backward compatibility and rollback, rather
  than relying on the label.

## Workstreams and dependencies

| Order | Workstream                             | Audit IDs                                                                                            | Responsible role                     | Dependencies / gate                                          |
| ----- | -------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------ |
| 0     | Containment and incident assessment    | 01, 02                                                                                               | Security lead + operator             | Immediately; production action only with authorization       |
| 1     | Deliverable authorization              | 01                                                                                                   | Application/security engineer        | Independent; first code fix                                  |
| 2     | Backup credential handling             | 02                                                                                                   | Release engineer                     | Independent; before a dump drill                             |
| 3     | Safe errors and logging                | 03, 04                                                                                               | Application/security engineer        | Independent; coordinate error contracts with workstream 1    |
| 4     | Deployment identity, grants, TLS       | 06                                                                                                   | Database + platform owner            | Role inventory before RLS design or enforcing release checks |
| 5     | RLS design, implementation and rollout | 05; [#77](https://github.com/jtanori/com/issues/77)                                                  | Database + application engineers     | Workstreams 1 and 4; staged, real DB and pooler verification |
| 6     | Audit-log integrity                    | 07                                                                                                   | Database + security engineer         | Role model from workstream 4; consider FK behavior           |
| 7     | Recovery and data rights               | 08; [#80](https://github.com/jtanori/com/issues/80), [#84](https://github.com/jtanori/com/issues/84) | Operator + privacy/legal owner       | Pre-production phase; backup handling fixed first            |
| 8     | Final release assessment               | All                                                                                                  | Release owner + independent reviewer | All required gates and evidence, including actual deployment |

Workstreams 1–4 can proceed in parallel with coordinated ownership. Workstream 5
must not start enforcement before the role and compatibility decisions are proved.
Workstream 7 is intentionally a pre-production release gate, not an assumption
that either issue is already complete.

## 0. Containment and exposure assessment

1. Confirm whether any deployment is reachable and whether real deliverables or
   direct database credentials have ever been used. This is an operator task;
   do not infer exposure merely from source code.
2. If a deployment exists, have an authorized owner decide whether to restrict
   or disable the vulnerable download action temporarily. Do not disable a live
   feature or touch customer data without approval. Evaluate already issued
   presigned links: blocking the application action does not necessarily revoke
   links already issued; their provider, lifetime and revocation options must be
   assessed.
3. Review access to historical release logs and `pg_dump` fallback use. If
   credential exposure is confirmed or cannot be bounded to an acceptable risk,
   follow the incident process and rotate the affected credentials with an
   authorized, tested deployment plan. Rotate signing/storage credentials only
   after assessing their effects on sessions, links and rollback.
4. Record a sanitized incident decision: owner, affected environment, evidence
   source, containment, rotation decision, and time for reassessment. Do not
   paste actual credentials or full logs into the tracker.

**Acceptance:** deployment/exposure status is confirmed by the owner; any
approved containment and credential response are recorded. An investigation
that finds no evidence of exposure is not proof that exposure was impossible.

## 1. Deliverable access: DBSEC-01

**Target:** `src/app/actions/deliverables.ts`, account download API, order proof
and order ownership modules, storage boundary, corresponding tests and domain
and security documentation.

1. Define one server-side authorization policy for a deliverable and its
   linked order. Resolve identity from the verified session, not request fields;
   resolve guest proof from the existing signed, order-bound proof mechanism.
   Check that a valid proof belongs to the exact associated order and is not
   expired. A random deliverable ID, email address, order existence, or receipt
   page render alone must not confer authorization.
2. Specify legacy cases before coding: null `deliverables.user_id`, mismatched
   deliverable/order owners, guest orders, missing/deleted order, ownership
   changes and proof presented by a signed-in non-owner. Default ambiguous or
   inconsistent ownership to denial. Explicitly define whether staff access is
   permitted and keep collaborators within their existing capability and
   revenue-opacity constraints.
3. Apply the same policy at every entry point that produces a download URL,
   including the server action and API. Avoid a second unguarded service call
   after the authorization decision: use the authorized record or revalidate
   it in a safe transaction/snapshot. Never expose storage keys, provider error
   messages or proof values in responses or logs.
4. Issue a short, documented presigned URL only after authorization. Confirm
   object storage is private; avoid URL logging and document expiration and
   revocation limitations. Keep denied/missing responses indistinguishable.
5. Add direct-action, route and live integration/E2E coverage for: anonymous
   without proof; valid, expired, malformed and other-order proofs; user A vs B;
   user-owned and guest orders; null-user legacy rows; user/order mismatch;
   collaborator, admin and owner; deleted/missing order or object; signer error;
   and no signed URL generated on denial. Include access across separate
   requests, not only a previously rendered page.

**Acceptance:** every path applies the same verified decision; negative tests
prove the signer is never called on denial; guest and owner success cases work
against a real isolated DB and real test object storage; CI and targeted browser
journeys pass. The temporary mocked demonstration is not final evidence.

## 2. Backup credentials and artifacts: DBSEC-02

**Target:** `scripts/deploy/backup.ts`, its tests, release workflow and
`docs/operations/OPERATIONS.md`.

1. Remove the database URL and password from `pg_dump` arguments. Use a
   runner-compatible short-lived credential file or equivalent protected
   mechanism; if using `PGPASSFILE`, restrict file permissions to the current
   user, handle escaped characters and Unix/Windows/platform requirements, and
   remove it on success and every failure path. Non-secret connection metadata
   may use `PG*` variables. Do not assume environment variables are hidden from
   privileged local processes.
2. Sanitize command failures and provider errors without printing subprocess
   command lines, connection strings, environment contents or passphrases.
   Preserve useful exit status and a safe diagnostic identifier.
3. Create plaintext dumps in a protected temporary location with restrictive
   permissions; encrypt before publishing, verify artifacts, and clean up on
   success/failure. Assess crashes or interrupted processes, retention, access
   controls and encryption-key availability. No secret or plaintext dump goes
   into Git, CI artifacts, PR comments or logs.
4. Test synthetic passwords containing delimiters and encoding, command
   arguments, file permissions, stderr/error paths, interruption/cleanup,
   encryption and restore. Exercise real `pg_dump`/`pg_restore` on an owned
   disposable database and validate the workflow's artifact access policy.

**Acceptance:** synthetic secrets do not appear in arguments or captured error
and log output; temporary secrets and plaintext are protected and cleaned;
real dump encryption and isolated restoration succeed; CI evidence links to the
run. Incident review from workstream 0 is complete or explicitly ongoing.

## 3. Error responses and logging: DBSEC-03 and DBSEC-04

**Target:** `src/app/api/v1/_lib/http.ts`, server actions, structured logger,
DB migration/seed and backup error handlers, logging tests and operations docs.

1. Inventory every catch/response/log boundary that may receive database,
   storage, payment, auth, migration or subprocess errors. Replace string/regex
   classification of arbitrary exceptions with explicit typed errors or safe
   error codes; unexpected failures return a generic production response.
2. Maintain intentional status contracts by introducing explicit domain error
   types where required; do not turn authorization, validation or payment
   failures into silent success or weaken 404-for-ownership-denial behavior.
3. Never serialize raw SQL, query parameters, error causes, arbitrary error
   messages/stacks, secrets, customer email or signed URLs to user responses or
   ordinary logs. Log allowlisted metadata and a correlation ID; define a
   separately protected diagnostic route if needed. Key-name masking alone is
   not enough for free-form `Error` strings. Review raw `console` calls too.
4. Test unexpected errors containing each old matching keyword, SQL and
   synthetic PII/credentials, nested causes, arrays, non-Error exceptions and
   provider/subprocess failures. Verify production responses, logs and CI
   artifacts contain none of the synthetic values; test intended typed errors
   retain correct status codes.

**Acceptance:** production responses and ordinary logs expose no seeded
synthetic secrets/PII/query parameters; typed error behavior and useful safe
observability remain verified by unit and integration tests. Document log
access, retention and the incident review from workstream 0.

## 4. Runtime and migration role model: DBSEC-06

1. Database/platform owners inventory the actual runtime, migration, worker,
   backup, administrative and bootstrap identities in an authorized
   production-equivalent environment. Record **names or pseudonyms and
   privilege facts only**, not credentials, connection strings or customer data.
2. Design least privilege: separate migration/owner rights from ordinary
   runtime; minimize grants on schemas, tables, sequences and functions; prevent
   the restricted runtime from owning protected tables, being superuser or
   having `BYPASSRLS`. Examine membership and `SET ROLE`/`RESET ROLE`, inherited
   grants, public/default privileges and `SECURITY DEFINER` search paths. If a
   privileged system path is unavoidable, document exactly who can invoke it,
   audit it and state the shared-credential/SQL-injection limitation honestly.
3. Confirm Neon supports the required role operations and transaction pooler
   behavior with the intended credentials. Separate endpoint URLs do **not**
   establish separate roles. Define credentials provisioning, rotation,
   rollback, network restrictions, protected environment and incident response.
4. Verify encrypted transport and server identity/certificate validation for
   both runtime and direct connections using a supported provider configuration;
   avoid equating `sslmode=require` alone with verified identity. After the
   contract is agreed, make a missing or unsafe required setting a release
   **block**, with negative tests and no secret disclosure.
5. Provide a read-only privilege inventory and verification procedure; test
   non-privileged failures for unauthorized DDL, cross-role assumption and
   forbidden table operations. Review runtime vs migration credentials and
   public/default grants again after migration.

**Acceptance:** sanitized evidence identifies each principal, owner, role
attributes/memberships and relevant effective grants, and proves required TLS,
least-privilege and provider/pooler behavior. Any exception names its owner,
rationale, expiration and compensating control.

## 5. RLS as defense in depth: DBSEC-05 / #77

### 5.1 Design and compatibility

1. Write and review an ADR defining the limited threat model, trust boundary,
   roles, scoped transaction helper, trusted identity source, admin/system and
   guest/bootstrap pathways, and observability. Explicitly note that a
   caller-settable `app.user_id` and a shared login with privileged access do
   not resist arbitrary SQL or stolen credentials. Do not claim otherwise.
2. Inventory **all** readers/writers, including direct SQL in app routes,
   actions, services, session authentication, checkout, carts, workers,
   webhooks, seeds, migrations and admin. Identify which queries must be
   customer-scoped, guest-proof-scoped or system-scoped. Specify transaction
   propagation and nested transaction behavior so an unscoped shared `db`
   query cannot silently bypass a scoped transaction.
3. Define policies and grants per operation, including `USING` and `WITH CHECK`:
   - `orders`: signed-in owner; guest order proof and approved staff/system
     access are separate paths. Do not grant collaborator access to financial
     data merely because the row is assigned.
   - `order_items`: derive access from the parent order and prevent inserting
     or moving a child to another user's order.
   - `bookings`: customer ownership and assigned collaborator as appropriate;
     apply column/projection controls for sensitive fields.
   - `deliverables`: link to the authorized order and explicitly handle legacy
     null-user rows, mismatch, deletion and storage authorization.
   - `carts` and `cart_items`: authenticated owner or verified guest-cart
     possession; preserve item deletion and guest-to-user cart merge without
     allowing access to a different customer's cart.
   - `sessions`: self scope where identity is known; define a narrowly bounded
     signed-token bootstrap path so session lookup does not become circular.
4. RLS is row filtering, not column security. Preserve collaborator operational
   projections and enforce sensitive-column restrictions through grants/views
   or another tested boundary. Do not equate a permissive system policy on a
   shared login with protection from a compromised login.

### 5.2 Staged delivery and verification

1. Provision and check roles/grants in a disposable environment first; add
   context plumbing that fails closed if required roles or context are absent.
   Use parameterized transaction-local context and clean up on commit, rollback,
   exceptions and connection reuse. Never leak user context across requests.
2. Move ownership paths to explicit contexts with tests **before** enabling
   enforcement. Maintain a safe old-version path during deployment and rollback;
   create policies and enable/force RLS only in a separately reviewed release
   whose old/new compatibility is demonstrated. If this cannot be done without
   a brief incompatible transition, require an approved maintenance/rollback
   plan rather than marking it additive.
3. Test every table for A vs B reads, inserts, updates, moves across owners and
   deletes; missing, malformed and stale context; no role / wrong role; owner,
   collaborator, admin, worker, guest and bootstrap paths; child-parent
   constraints; and `FORCE ROW LEVEL SECURITY` using a real **non-owner,
   non-superuser, non-BYPASSRLS** role. Confirm the actual runtime role and
   pooler match test assumptions. Include simultaneous pooled transactions,
   backend reuse after success/error/rollback, and privilege-switch tests.
4. Test admin and account E2E, signed guest proof and checkout, bookings,
   payments/webhooks and background jobs. Validate migration drift, clean DB
   install, old-version rollback, seed and restore. Run authorized Neon pooled
   and direct-endpoint tests with synthetic data; retain CI PostgreSQL 16
   coverage separately.

**Acceptance:** seven-table policies, grants and scoped service paths work in
real integration tests; non-owner cross-user access and invalid writes fail;
all authorized paths and rollback work; provider and pooler evidence is
recorded. Prototype tests alone do not meet these criteria. Update #77's
threat-model wording only through the repository's current tracker process and
with owner agreement; do not check off criteria without evidence.

## 6. Audit trail integrity: DBSEC-07

1. Decide the audit threat model and retention authority. Separate the role
   that appends records from the role permitted to manage retention/schema.
   Test effective privileges against `UPDATE`, `DELETE`, `TRUNCATE`, ownership
   and role escalation—not just app-level API behavior.
2. Resolve the existing `actor_user_id ... ON DELETE SET NULL` interaction
   before choosing immutable triggers or grants. Avoid blocking legitimate
   account deletion or destroying audit attribution; coordinate with #84.
3. Evaluate independent, access-controlled export/alerting and write failure
   handling. Explicitly document what a privileged database operator can still
   alter and how tampering would be detected.

**Acceptance:** a real restricted runtime role cannot tamper with audit history;
legal retention/deletion workflows and owner-governance operations still work;
monitoring and access to exported records are tested and documented.

## 7. Pre-production recovery and privacy: DBSEC-08

- **Recovery (#80):** with owner approval, create/identify an isolated preview
  target and a known backup, verify target identity before any write, restore a
  branch and encrypted dump as applicable, compare migration counts and agreed
  data checks, run application smoke and a rollback rehearsal, measure RPO/RTO,
  test access to recovery keys, and preserve sanitized evidence. Test restore
  failure, wrong-target refusal, missing key and contract-migration rollback
  guard. Do not use `--force` as a shortcut.
- **Privacy (#84):** inventory every personal-data source and recipient,
  including sessions, guest orders, backups, logs and storage. Design verified
  identity, request intake, export, rectification, deletion/anonymization,
  retention, financial/legal holds, backup expiration and response deadlines.
  Have qualified privacy/legal counsel review the jurisdictional requirements;
  test cross-user denial and scheduled retention in dry run and real isolated
  execution. Complete UI, audit trail and owner processes.

**Acceptance:** owner-reviewed drill evidence and privacy/legal sign-off meet the
respective issue criteria. Neither a branch backup nor a technical test alone
proves RPO/RTO or legal compliance.

## 8. Final evidence and release gate

The release owner collects a dated evidence bundle tied to the **exact release
SHA**, environment and migration set, with no secrets or customer data:

- Closed or explicitly accepted DBSEC findings, PR/issue links, owner and
  reviewer; no unresolved critical finding or expired exception.
- `npm ci`, production dependency audit, typecheck, lint, unit tests, real
  PostgreSQL integration, build, browser E2E, migration drift/safety and all
  required CI checks green on the final commit. Re-run time-sensitive audits.
  Separately assess the known development-dependency advisories; a production
  audit does not cover CI/dev tooling.
- Real-role and policy checks for each protected table, non-owner cross-user
  denial, negative writes, pool isolation, guest/privileged journeys, financial
  opacity, safe errors and logs, private object storage, and credential hygiene.
- Authorized hosted preview checks for session, guest checkout, signed
  downloads, role boundaries, provider behavior, DB role/grants, TLS/network,
  backup and recovery; include Neon pooler evidence. Record unmet tests as
  blockers rather than substituting mocks.
- Verified restore/rollback and data-rights evidence, incident/on-call contacts,
  operational runbooks and a tested key rotation path. Keep #80 and #84 in this
  pre-production gate.
- Independent security review or penetration test with written scope and
  authorization; record remediation/retest and residual limitations.
- Explicit written go/no-go from the accountable release and security owners,
  plus privacy/legal owner where applicable. Production role and provider
  checks cannot be inferred from this repository-only assessment.

## Suggested first PRs

1. **PR A — DBSEC-01:** centralize and enforce deliverable authorization;
   include regression tests and private storage checks.
2. **PR B — DBSEC-02:** protect backup credential transport and errors; prove
   cleanup and isolated dump/restore behavior.
3. **PR C — DBSEC-03/04:** typed production errors and safe structured logs;
   include deliberate synthetic-leak tests.
4. **PR D — DBSEC-06:** document and test the proposed deployment role/TLS
   contract; enforce only after the platform owner confirms compatibility.
5. **PR E onward — DBSEC-05/07:** reviewed role/ADR and context preparation,
   then separately staged policy enforcement and audit-log hardening.

No new GitHub issues or issue numbers are created by this document. Before
opening implementation PRs, review existing issues for overlap and create or
update appropriately scoped tracker records with the agreed acceptance tests.
