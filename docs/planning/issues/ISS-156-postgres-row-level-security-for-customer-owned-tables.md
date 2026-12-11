# ISS-156: Postgres row-level security for customer-owned tables

- **Issue**: ISS-156
- **Status**: Partial — policies, grants and a non-owner role are committed as an expand/contract pair and tested; the application is **not** wired to them, so RLS is not enforced yet. The enforcing migration (0019, staged outside `drizzle/`) is a contract migration and ships only with the enforcement release.
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P1 — `security`, `database`
- **Subsystem**: `src/infrastructure/db/{schema.ts,client.ts,rls-context.ts}`, `drizzle/0018_rls_role_and_helpers.sql` + `docs/migrations/0019_rls_policies.contract.sql`, `src/modules/**` query helpers, `tests/integration/rls-policy-enforcement.test.ts`
- **GitHub**: #77 — https://github.com/jtanori/com/issues/77
- **Depends on**: none
- **Blocks**: ISS-142 (authorization hardening) benefits; ISS-160 (dependency upgrade) reduces urgency
- **Access-path review draft**: [`ISS-156-RLS-ACCESS-MATRIX.md`](./ISS-156-RLS-ACCESS-MATRIX.md). This classifies current callers; it does not approve final grants or production cutover.
- **Source**: `docs/planning/GLOBAL-AUDIT.md` (canonical cross-references preserved)

## Problem

GLOBAL-AUDIT **G-A01**: there is no database-level authorization. `grep enableRowLevelSecurity|CREATE POLICY` over `schema.ts` and all migrations returns nothing — every ownership rule lives in application code (`orders.userId === session.userId`, collaborator scoping, deliverable ownership). Three consequences:

| Risk                                | Consequence                                                          |
| ----------------------------------- | -------------------------------------------------------------------- |
| One missed `WHERE`                  | A future query returns another customer's orders; no backstop exists |
| drizzle-orm SQLi advisory (ISS-160) | An injection reaches every row in every table                        |
| Leaked credential / runaway script  | Read access to all PII until the credential is rotated               |

The API layer already returns 404-not-403 for cross-tenant reads (a strength), but nothing enforces it below the application.

## Scope

### Phase A — session context plumbing

- Add `withUserContext(userId, fn)` in `src/infrastructure/db/client.ts`: opens a transaction, `SET LOCAL app.user_id = $1`, `SET LOCAL role = 'app_user'`, runs `fn(tx)`.
- Migrate the four ownership-critical read paths: `orders/service.ts`, `bookings/service.ts`, `deliverables/service.ts`, `cart/service.ts`.
- Keep the service-role connection for admin/owner paths (explicit `withSystemContext`).

### Phase B — policies (expand phase, additive)

- `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` on `orders`, `order_items`, `bookings`, `deliverables`, `carts`, `cart_items`, `sessions`.
- `orders`: `USING (user_id = current_setting('app.user_id', true)::uuid)`.
- `bookings`: owner via `user_id`, and collaborator via `collaborator_id = current_setting('app.user_id')::uuid OR user_id = ...`.
- `deliverables`: `user_id` match, plus order-owner match for legacy `user_id IS NULL` rows (see ACCOUNT-AUDIT U-C05).
- `sessions`: self only.
- Grants: application role gets `SELECT/INSERT/UPDATE` only on policy-permitted rows; no `DELETE` on `orders`.

### Phase C — verification

- Integration test per table: as user A, attempt to read/write user B's row via raw SQL → expect zero rows / error.
- `npm run verify` must stay green (36 integration suites).
- Document the pattern in `docs/domains/identity-auth.md`.

## Acceptance criteria

- [ ] `withUserContext` / `withSystemContext` are used by the ownership services.
      **Partially implemented locally, not wired:** `withUserRlsContext` is strict and
      `withUserRlsContextBridge` is an explicit pre-enforcement-only helper; both have
      local PostgreSQL integration coverage. No ownership service calls either helper
      yet, system access is not implemented, and paths still use the shared `db`.
      This remains a blocker for enforcement, not a documentation gap.
- [x] Policies and the role are committed, as an expand/contract split.
      `drizzle/0018_rls_role_and_helpers.sql` (**expand**, journaled) creates the
      role and helper functions and touches no table.
      `docs/migrations/0019_rls_policies.contract.sql` (**contract**,
      `allow-destructive`) holds the seven policies, grants and ENABLE/FORCE.
      The enforcing half is **not additive** — measured on PostgreSQL 19,
      `FORCE` also restricts a non-superuser table owner (zero rows read, `42501`
      on insert), and a policy scoped `TO app_rls_runtime` denies all access to
      any other role.
      0019 is deliberately **not** in the journal yet: a journaled contract
      migration fails every normal release preflight (`pending-contract`) and is
      rejected by the N-1 check, which would block all ship-able releases —
      including the one deploying 0017. It is published with the enforcement
      release, alongside the credential switch.
- [x] Integration tests prove cross-tenant reads return zero rows for each table.
      `tests/integration/rls-policy-enforcement.test.ts` — 42 tests as a real
      `NOSUPERUSER NOBYPASSRLS` non-owner login: cross-tenant reads and writes on
      all seven tables, child-parent moves, guest possession, legacy NULL-user
      deliverables, missing/malformed/stale context, pooled reuse, rollback,
      concurrency. Verified against the bug: neutering one `USING` clause fails six,
      removing the collaborator arm fails one, removing the collaborator's
      line-item read fails one, dropping the parent-order consistency check fails
      two, dropping `user_id IS NULL` from the cart guest arm fails two, and
      merging the order_items read and mutation policies back into one `FOR ALL`
      lets the DELETE test catch a collaborator deleting line items, and giving
      orders/bookings a collaborator write arm lets the ownership-theft test
      catch a collaborator taking the customer's order. One further test pins
      the cutover trap: a `WITH INHERIT FALSE` member reports
      `pg_has_role(...,'MEMBER') = true` while losing every grant.
- [ ] Admin/owner paths still work end-to-end (E2E admin + account specs green).
      **Not applicable yet** — enforcement is not active, so no path was converted
      and none was broken. The owner-path regression is guarded inside the suite
      (the owner still sees every row), and that assertion fails if the migration
      ever starts breaking the live application.
- [ ] `docs/domains/identity-auth.md` documents the two contexts and when to use each.
      **Not done.** Documenting a context wiring that does not exist would be
      premature; the policy semantics are in ADR-042 instead.

## Remaining work (the rest of #77)

1. Convert the four ownership services (`orders`, `booking`, `deliverables`,
   `cart`) to take a transaction and run inside a scoped context; add
   `withSystemContext` for admin, guest-order proof, export/deletion/retention,
   jobs and webhooks. ~22 files read or write the seven tables today.
   **Collaborator status updates on orders and bookings must go through that
   system-context path with explicit authorization**: the policies make writes
   owner-only because a collaborator write arm let the collaborator take
   ownership, and RLS cannot distinguish the two.
2. Thread transactions so no scoped operation can fall back to the shared `db`.
3. **Resolve which role the runtime actually is.** `check-env-contract` requires
   `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to have different usernames, so the
   runtime credential may be neither the table owner nor `app_rls_runtime`. The
   options are to make the runtime inherit from `app_rls_runtime`, or to re-point
   the policies at the real role. Decided from the hosted role inventory, not
   assumed. **Membership is not inheritance:** a login granted the role
   `WITH INHERIT FALSE` still reports `pg_has_role(..., 'MEMBER') = true` while
   losing every grant (measured, `42501`), so the cutover check must assert
   `USAGE` or prove a read through the actual pooled login.
4. Check PgBouncer transaction-pooling behavior for `SET LOCAL` on the provider.
5. Re-run the admin and account E2E against enforcement, then apply
   `0019_rls_policies` through the contract workflow together with the runtime
   credential switch. The migration and the credential change are one coordinated
   release with a backup and a rollback plan; applying either alone is an outage.

## Verification level

Integration (real Postgres) + E2E

## Tracker

ADR-037 retired `sync-issue-plans.ts`; the GitHub issue body is the system of record. This file is scratch and may be archived when the issue closes.

<!-- synced-by: sync-issue-plans -->
