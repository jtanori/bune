# Database security remediation — agent handoff

Date: 2026-12-09. Working branch: `arena/2ab10cd8-com`. This is **incomplete work**, not release approval. The user wants the implementation completed, not another audit or a repeated progress summary. Continue from the repository state; do not restart the work or claim the plan is done.

## Source of truth

- Plan and acceptance gates: `docs/planning/DATABASE-SECURITY-REMEDIATION-PLAN.md`.
- Findings and evidence: `reports/DATABASE-SECURITY-AUDIT-2026-12-09.md`.
- RLS threat-model assessment: `reports/ISS-156-RLS-ASSESSMENT.md` and `docs/adr/ADR-042-scoped-rls-and-audit-guards.md`.
- Follow `AGENTS.md`, the sandbox toolchains guide, migration workflow ADR-029, and documentation matrix ADR-030. The user selected RLS **defense in depth against accidentally omitted ownership predicates**, not a defense against arbitrary SQL or stolen shared credentials. Application authorization remains mandatory. Do not silently redefine issue #77's original acceptance criteria.

## What is present

- DBSEC-01: shared, order-bound authorization before deliverable signing for the server action and account API. Guest proof is restricted to the associated guest order; ambiguous ownership and skipped deliverables fail closed. Unit and PostgreSQL integration tests exist; the signer is mocked in the latter. Real bucket privacy, provider behavior and browser journeys remain unverified.
- DBSEC-02: `scripts/deploy/backup.ts` uses private temporary files and a pgpass file rather than a database URL in subprocess arguments; subprocess errors are masked. Tests use mocked executables. Real pg_dump/encryption behavior, interruption cleanup, artifact policy and recovery still need evidence. SIGKILL can leave temporary plaintext; read operations documentation before changing the procedure.
- DBSEC-03/04: generic unexpected API and selected action/webhook/worker errors, typed expected errors, omission of raw Error serialization, and safe job/contact/LLM failure descriptions. Several boundaries remain to inventory; historical data/logs are not sanitized automatically.
- DBSEC-06: static release checks require distinct configured runtime/migration usernames, explicit `sslmode=verify-full&sslrootcert=system`, and a non-pooled direct endpoint. `PROD_DATABASE_URL` is now the GitHub audit copy of the runtime URL; `PROD_DATABASE_URL_UNPOOLED` is the direct migration URL. This changes the protected-secret mapping: an existing installation may need an authorized update, since the push tool skips existing secrets by default. **Static URL checks do not prove actual deployed values, role grants, certificate verification, provider support, or pooler behavior.** `scripts/security/database-runtime-check.ts` provides partial read-only checks, not certification.
- DBSEC-07: generated **contract** migration `drizzle/0013_audit_immutability.sql` stages audit mutation guards. It deliberately permits superusers, and table owners can change/disable triggers. It preserves the existing actor FK `ON DELETE SET NULL` through a nested-trigger exception, so attribution can be lost. Review this design, its security limits, retention/legal interaction, role grants, export/alerting and operational rollback. It blocks the ordinary release preflight while pending; it is not deployed. Never label it a harmless expand migration.
- DBSEC-05: `src/infrastructure/db/rls-context.ts` is preliminary fail-closed transaction-local context, tested on disposable tables; **it is not wired into application queries, and no application RLS policies are enabled**. The isolated prototype demonstrates caller-settable identity spoofing and privileged role limitations.

## Next engineering work

1. Review the entire cumulative diff and the contract migration carefully. Do not weaken tests or deploy this mixed work unreviewed. Complete remaining response/log/subprocess boundary inventory and tests, including any residual raw SQL, credential, PII, signed URL, provider text and historical-record exposure. Preserve intended typed error and retry semantics.
2. Design and implement the runtime/migration/system role separation and full RLS plumbing and policies in stages. Inventory every reader/writer (API, actions, checkout, carts, guests, authentication bootstrap, admin/collaborators, jobs and webhooks). Preserve guest proof, cart merge, session lookup before identity, worker/admin paths and collaborator financial opacity. RLS cannot enforce column secrecy by itself. Propagate transaction objects consistently; no global DB escape from scoped operations. Account for old/new version rollout and rollback before enforcement. Test A/B reads and writes, child ownership, missing/stale/malformed context, guest and privileged flows, pooled reuse, concurrency, rollback and non-owner/non-BYPASSRLS roles on real PostgreSQL. Verify the actual provider role/pooler design separately.
3. Complete audit integrity with reviewed effective grants, independently protected export/alerting and tested failure handling; resolve actor attribution, retention and legal requirements. Verify old/new compatibility and an approved contract rollback procedure before any deployment.
4. Exercise backup credential handling with real compatible pg_dump/pg_restore/gpg and isolated synthetic targets, without treating a catalog listing as proof of recovery. Follow the explicit deferral below and obtain authorization for a restore/rehearsal. Check supported libpq and CA settings; verify actual runtime and direct TLS with the provider and safe certificate validation, not just URL syntax. Confirm deployment identity and exposure/rotation decisions with an authorized owner.
5. Finish real-service integration, browser E2E, build, migration drift/safety and independent security review, and capture evidence tied to the final commit. No production reads, deployments, credential rotation, restores or penetration tests without explicit authorization and verified targets.

## Verification already observed

- Latest unit run: 1,391 passed; typecheck and lint passed. Schema generation reported no drift and migration-safety checks passed on an isolated PostgreSQL 19 database with the staged migration.
- A full integration run on a seeded disposable PostgreSQL 19 instance: 292 passed, 10 failed. The failures exercised unavailable MinIO or Mailpit; this is not a full pass. Real PostgreSQL 16/CI, storage, mail, provider, build and browser evidence are still needed. A prior full `npm run verify` failed at integration; later test fixture fixes were validated in a separate integration run, not a full successful verify.
- Docker, normal local services and `.env.local` were absent in this sandbox. The embedded local PostgreSQL process was stopped. Toolchain and `/tmp` state may not persist across sessions; re-check before use. Never overwrite `.env.local` or initialize/migrate/seed an unverified target. `scripts/verify.sh` overwrites tracked `reports/FINAL_RELEASE_REPORT.md`; preserve and restore it during local runs.
- `npm ci` reported 10 moderate and 2 critical full/dev dependency advisories. Earlier production-only npm audit showed zero findings, but that is not an assessment of dev/CI dependencies and should be rerun for current evidence.

## Standing user constraints

- The actual #80 backup restore/rollback rehearsal and #84 data-subject rights work are deferred to pre-production. Do not claim they are completed or perform a production rehearsal now.
- #60 ISS-130 is verification/human-evidence only: do not implement code or fabricate human confirmation; it still requires a real downstream repository run and human confirmation.
- Release is **no-go** until the plan's gates and accountable-owner sign-off are satisfied. Do not access or change production without authorization. Do not post credentials, production URLs, signed links, customer data or raw sensitive logs in evidence.
