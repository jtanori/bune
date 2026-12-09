# ISS-213 — No way to revoke one user's sessions, and a rejected cookie leaves no trace

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.
- **Status**: Proposed
- **Severity**: Medium
- **Findings**: (new — surfaced while implementing ISS-212)
- **GitHub**: #125

## Problem

ISS-212 gave `BETTER_AUTH_SECRET` real meaning: sessions are `v1.<sid>.<mac>`,
the MAC is verified before any query, and rotating the secret invalidates every
issued session at once. That is a correct and complete answer to the finding it
closed.

It is also the *only* containment action available. Two gaps follow from that.

### 1. There is no per-user revocation

Every place main deletes a session row is one of two things:

| Location | Purpose |
| --- | --- |
| `identity/service.ts:148` | deleting the row it just found to be expired |
| `identity/service.ts:164` | `invalidateSession(token)` — a user logging **themselves** out |

There is no `revokeUserSessions(userId)` and no `revokeAllSessions()`. A
whole-tree search for either returns nothing.

*Effect:* when one account is suspected compromised — a shared laptop, a leaked
password, a support report — the only lever is rotating `BETTER_AUTH_SECRET`.
That signs **every** user out of **every** device, and on the deployment that
owns the secret it is a config change plus a redeploy. The proportionality
problem is what makes this matter: an operator facing that choice tends to do
nothing and hope the 30-day TTL is fast enough. It is not.

Note that main's `invalidateSession` deliberately does nothing when the MAC does
not verify (`if (!sid) return;`). So a token is only deletable by presenting it —
an attacker holding a stolen session cannot be logged out by any means short of
rotating the global secret.

### 2. A rejected cookie is indistinguishable from no cookie

`validateSessionToken` returns `null` for four different situations:

- no cookie at all — a normal anonymous visitor;
- a cookie whose MAC does not verify — a forgery attempt, or a token from before
  a key rotation;
- a cookie naming a row that no longer exists — revoked or already expired;
- a cookie naming an inactive user.

The first is the overwhelmingly common case and should stay silent. The other
three are security-relevant and are currently **indistinguishable from it**, and
produce no log line, no metric and no alert.

*Effect:* after a rotation, "users are being logged out" and "someone is
replaying a stolen token" look identical, and both look like silence. The one
detection signal a signed-session scheme makes available is the MAC failure, and
it is being discarded.

## Why this is separate from ISS-212

Both items were in the first draft of the ISS-212 fix. They were dropped when
ISS-212 landed independently (PR #121 / `bd2d2c1`) because **neither is in
ISS-212's acceptance criteria**. ISS-212's stated containment action is "rotation
revokes all sessions", which main delivers exactly.

Keeping them inside a closed issue would misrepresent what was verified. They
are filed here so the gap is tracked rather than living only in a design note.

## Proposed work

1. `revokeUserSessions(userId): Promise<number>` and
   `revokeAllSessions(): Promise<number>` in `identity/service.ts`, returning the
   count deleted so a caller can report it.
2. An audited wrapper gated on `users:manage`, writing
   `sessions.revoked_user` / `sessions.revoked_all` to `admin_audit_log` with the
   actor and the count.
3. Split the validation result so callers can tell "no cookie" from "cookie that
   did not verify": return `{ user, rejected: "missing" | "unknown" |
   "revoked_or_rotated" }` rather than `null`.
4. Log `security.session_rejected` on the non-`missing` cases, throttled to one
   row per hour per reason — a revoked user reloading a page must not produce a
   row per request.
5. A minimal admin surface to invoke 1–2. A single page listing live sessions
   grouped by user with a "sign out everywhere" button is enough; this is not a
   request for a full device-management UI.

## Acceptance criteria

- [ ] `revokeUserSessions(userId)` ends that user's sessions and leaves every
      other user's intact.
- [ ] `revokeAllSessions()` ends every session.
- [ ] Both are reachable only with `users:manage`, and both write an audit row
      naming the actor and the number of sessions ended.
- [ ] A role without `users:manage` is refused **and** ends no sessions — the
      refusal must be tested, not just the happy path.
- [ ] `validateSessionToken` distinguishes missing / unknown / revoked-or-rotated.
- [ ] A rejected cookie writes at most one `security.session_rejected` audit row
      per hour, and a request with no cookie writes none.
- [ ] Unit + integration coverage; no schema migration.

## Notes for whoever picks this up

- Every `sessions.token` predicate must go through `sessionLookupKey` (main's
  helper) or a test will silently match nothing. This bit four fixtures during
  the ISS-212 work — three integration files and `tests/e2e/legal-owner.spec.ts`
  — and each looked like "auth is broken" rather than "the test is stale".
- The throttle is not free: a plain check-then-insert races, because one request
  performs two session lookups (the page guard and the validator) that run in
  parallel. Two rows per event is the symptom. A transaction-scoped advisory
  lock on the time bucket serialised it correctly in the abandoned draft.
- Do not add an admin **setting** for the signing key or any of this. It is
  unavoidably secret and `no-ambient-admin-reads` correctly blocks reading it
  from settings (ADR-035).
