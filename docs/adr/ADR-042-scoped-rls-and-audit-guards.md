# ADR-042: Staged scoped database access and audit guards

- **Status:** Proposed; not evidence of a production deployment or launch approval.
- **Date:** 2026-12-09

## Decision

Application authorization remains mandatory. Scoped RLS is intended only to
reduce the effect of accidentally omitted ownership predicates, not to defend
against arbitrary SQL, a stolen runtime credential or a malicious database
owner. PostgreSQL custom settings are writable by the caller. A shared login
that can switch to a privileged role also defeats this boundary.

`withUserRlsContext` is preliminary plumbing, not an authorization entry point.
It requires a verified session-derived UUID, a non-elevated non-owner runtime
identity and forced RLS on all seven target tables. It uses parameterized
transaction-local context, and checks for stale context. Every operation inside
its callback must use the transaction object. It is not yet called by application
paths; forced RLS without compatible policies and a separately verified role
would break guest carts, session bootstrap, workers and old versions. The helper
checks flags and role properties, not the correctness of policies or all
privileges. It does not solve nested transaction propagation or prevent a caller
from using the global database connection. Do not enable enforcement on that
basis alone.

Contract migration `0013_audit_immutability` adds database triggers blocking
ordinary non-superuser UPDATE, DELETE and TRUNCATE on `admin_audit_log` while
preserving INSERT and the existing `users` foreign key `ON DELETE SET NULL`.
The latter deliberately removes the actor reference but leaves the other fields
unchanged; it is not immutable attribution. The exception relies on nested
trigger execution and does not replace restricted DML/DDL grants. A table owner
can disable or replace triggers, and a superuser is explicitly exempt (and could
in any event disable the guards). The production runtime must not be an owner,
superuser, BYPASSRLS role or member of a role it can use to bypass protections.
Independent tamper-evident export and alerting remain unimplemented.

The audit migration is a **contract**, not an expand migration. It blocks the
standard release path until the separate contract process is authorized. Before
applying it, establish and test production-equivalent roles, actor-deletion,
retention/legal holds, old/new application compatibility and a backup. A rollback
requires an approved privileged operator to disable or remove guards; redeploying
old code does not reverse the database change. This is not authorization to
perform a production migration or a restore drill. Privacy/retention decisions
and the recovery rehearsal remain pre-production gates (#84 and #80).

## Verification and limitations

Isolated PostgreSQL integration tests create and discard their own database and
roles, including a non-superuser audit-table owner and runtime login. They check
append, tamper and FK behavior, plus scoped transactions, stale/invalid context,
rollback and parallel user isolation. They do not prove provider role support,
Neon pooling, production grants, TLS identity verification, actual policy
coverage, independent audit export, retention or production readiness. See the
[remediation plan](../planning/DATABASE-SECURITY-REMEDIATION-PLAN.md) and
[role inventory](../security/DATABASE-ROLE-INVENTORY.md).
