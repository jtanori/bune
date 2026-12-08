# ADR-038: Auth containment linearization for session revocation

- **Status**: Proposed
- **Date**: 2026-12-08
- **Issues**: #145 / ISS-218
- **Related**: ADR-030 (documentation synchronization), ADR-037 (GitHub issue as record)

## Context

Session revocation was authorized by a captured `CurrentUser` role before its delete
transaction. A role change, deactivation, global revocation, or expiry could commit after
that admission check but before the delete, so an already-authorized request could still
remove sessions during recovery. A second role check without serialization has the same
race.

The guarantee must cover both global and per-user revocation, coexist with owner-governance
role changes, avoid cross-revocation deadlocks, and fail closed without writing a success
audit row. The signing-key rotation and in-flight sign-in issuance paths are separate
security questions and must not be conflated with this fix.

## Decision

1. Every participating containment operation takes a single transaction-scoped PostgreSQL
   advisory lock (`pg_advisory_xact_lock`, key `1936028518`):
   - global session revocation;
   - per-user session revocation;
   - role change/demotion;
   - user deactivation when such a path exists.
2. Inside the lock, revocation re-verifies the presented cookie token, re-reads the current
   `users` role and `isActive`, and checks `sessions.expiresAt`. The captured actor role is
   only a fast-fail hint. Deletion and the `sessions.revoked_user` / `sessions.revoked_all`
   audit row commit in the same transaction.
3. Lock order is fixed: `owner_governance` row first, then auth containment. Revocation
   takes only the auth lock. No operation may take the reverse order.
4. A stale action throws `Forbidden`, deletes nothing, and writes no success audit. An
   action that commits first is the linearization point; later containment applies normally.
5. A bounded `lock_timeout` (5s) fails closed rather than proceeding.
6. No schema migration is required.

## Explicit limits

- **Sign-in issuance** is not a containment participant. A login already in progress may
  create a session after global revocation. Repeat revocation or rotate the signing key.
- **Signing-key rotation** is verified in-process by the token check. A request already
  admitted in an old process that still holds the old key is not fenced by the database
  lock. If that guarantee is required, add a DB-backed containment epoch in a separate
  decision.
- **Expiry** is checked at transaction time; it is not a background containment event.
- **Session issuance and logout** do not take the containment lock.

## Alternatives considered

| Alternative | Why not |
|---|---|
| Second role/session check without a lock | Still races between the check and the delete |
| Row locks on actor/target users only | Cross-revocations and global revocation create deadlock/ordering surface; a single lock is simpler |
| Serializable transaction + retry | More complexity and retry semantics for a low-volume admin operation |
| Persistent containment epoch | Needed only if a containment path cannot change actor session/role/active/expiry state (for example, cross-process key rotation) |

## Consequences

- Admin revocation and role changes serialize globally. This is acceptable for low-volume
  security operations and makes the ordering easy to test and explain.
- The guarantee is covered by deterministic real-PostgreSQL tests for containment-first and
  action-first, global and per-user, audit rollback, expiry, rotation, and concurrent
  revocations.
- The durable guarantee is documented in `docs/domains/identity-auth.md`,
  `docs/security/SECURITY.md`, and the incident runbook.
