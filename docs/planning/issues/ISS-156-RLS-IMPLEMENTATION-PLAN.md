# ISS-156 RLS implementation plan — proposed baseline

**Status:** Phase 0 inventory and local contract-test slice complete; Phase 1 executor wiring remains proposed. Journaled migration `0021` adds a database-level active-booking overlap constraint and was applied only to the disposable local database. No application call sites use the new RLS helpers; no RLS grants or production databases have been changed.

**Access inventory:** [`ISS-156-RLS-ACCESS-MATRIX.md`](./ISS-156-RLS-ACCESS-MATRIX.md)
**Architecture background:** [`ADR-042-scoped-rls-and-audit-guards.md`](../../adr/ADR-042-scoped-rls-and-audit-guards.md)
**GitHub tracker:** [#77](https://github.com/jtanori/com/issues/77)

## 1. Architecture decisions to carry into implementation

1. Keep the scope of #77 on its seven existing RLS tables. Record the remaining unprotected customer-data tables as residual risk / separate follow-up, not as an implicit scope expansion.
2. Keep a distinct authenticated-user path and a distinct system path. The user runtime cannot assume, inherit, or set the system role. Do not add an `app.system` custom setting or a shared-login `SET ROLE` escape hatch.
3. Both runtime logins are non-owner, non-superuser, `NOBYPASSRLS`. The system identity is separate and server-only. RLS still applies to it; explicit system-role policies permit only the reviewed table/command operations needed by trusted services. Application authorization remains required.
4. `app.user_id`, guest context, session bootstrap context, and any proof context are transaction-local presentation of an identity/proof already verified by server code. They are not authentication and do not protect against arbitrary SQL.
5. Keep explicit application projections for collaborator responses. RLS filters rows, not columns.

Role names for the proposed model:

- `app_rls_runtime` — `NOLOGIN` role for the user-scoped policies and grants.
- `commerce_app` — existing user runtime login, member of `app_rls_runtime` with effective inheritance; no system-role membership.
- `app_rls_system` — `NOLOGIN` role for the reviewed system operation policies and grants.
- `commerce_system` — separate server-only login, member of `app_rls_system`; no `BYPASSRLS`, no ownership, and no membership path from `commerce_app`.

These names align with the existing runtime and staged policy conventions, but final provisioned attributes and effective memberships must be proven against the actual target. Any system client also needs explicit privileges on non-RLS support tables used by its workflows; audit those before enabling the new connection. Do not silently grant schema-wide access by assuming the seven-table matrix covers those dependencies.

## 2. Proposed command-grant matrix for the seven protected tables

This is the target privilege envelope to validate against the access-path inventory. The role grants and RLS policies are separate controls; a command needs both a table privilege and a matching policy. No application path should receive a command merely because a broad grant is convenient.

| Table          | `app_rls_runtime` command grants / row policy                                                                                                                    | `app_rls_system` command grants / row policy                                                                                 | Notes                                                                                                                                                                                                                                                                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orders`       | `SELECT`, `INSERT`; owner rows only, plus assigned-collaborator `SELECT`; no `UPDATE` or `DELETE` unless a newly audited user workflow proves it necessary.      | `SELECT`, `INSERT`, `UPDATE`; all-row policy only for trusted system code; no `DELETE`.                                      | System paths: admin, payment/webhook, privacy, mail/job, guest checkout, and proof-bound reads. Collaborator writes require permission checks; no money in collaborator projection.                                                                                                                                                       |
| `order_items`  | `SELECT`, `INSERT`; reads follow owner/assigned parent order; inserts require owner parent. No `UPDATE` or `DELETE`.                                             | `SELECT`, `INSERT`; all-row policy only for trusted system code. No `UPDATE` or `DELETE`.                                    | Checkout inserts snapshots; payments/jobs/admin read. Collaborators read assigned order items only. Guest reads follow proof-bound order lookup.                                                                                                                                                                                          |
| `bookings`     | `SELECT`, `INSERT`, `UPDATE`; owner writes, owner/assigned collaborator reads. No `DELETE`. `UPDATE` is required for customer-owned cancel/reschedule workflows. | `SELECT`, `UPDATE`; all-row policy only for trusted system code. No `INSERT` or `DELETE` in the baseline.                    | Customer reservation insert and customer cancel/reschedule use user scope; admin/staff, payment lifecycle, privacy, jobs, and cross-collaborator availability use system scope. Availability selects only collaborator ID, time range, and status. Split the system availability read from the user-owned insert; test no double-booking. |
| `deliverables` | `SELECT`; owner rows and legacy ownerless rows through the owned order. No customer writes or `DELETE`.                                                          | `SELECT`, `INSERT`, `UPDATE`; all-row policy only for trusted generation/admin/privacy code. No `DELETE`.                    | Generation creates records; current deletion/retention paths anonymize/update rather than hard-delete. Download authorization precedes signing.                                                                                                                                                                                           |
| `carts`        | `SELECT`, `INSERT`, `UPDATE`, `DELETE`; account owner or verified guest possession.                                                                              | No system grant or policy in the baseline.                                                                                   | Merge uses a single transaction with both the authenticated user context and exactly one guest possession context.                                                                                                                                                                                                                        |
| `cart_items`   | `SELECT`, `INSERT`, `UPDATE`, `DELETE`; derives ownership from the parent cart.                                                                                  | No system grant or policy in the baseline.                                                                                   | Item deletion is required for remove/clear/merge; reject parent-cart moves.                                                                                                                                                                                                                                                               |
| `sessions`     | `SELECT`, `INSERT`, `DELETE`; self scope, plus exact session-token bootstrap after signed-cookie verification. No `UPDATE`.                                      | `SELECT`, `DELETE`; cross-user only for separately authorized revocation/retention. No `INSERT` or `UPDATE` in the baseline. | Authentication looks up only the verified presented session ID; admins can revoke only after capability checks. Retention only deletes its bounded expired set.                                                                                                                                                                           |

**Privilege cleanup:** the staged contract currently grants `DELETE` on `order_items` and `deliverables`, despite no normal application delete call appearing in the audited Drizzle call sites. The proposed matrix removes those grants. Keep cart and cart-item deletion, session deletion, and the existing no-delete order policy. Reconcile `commerce_app` direct grants and future default privileges so direct grants do not obscure which role grants the seven-table permissions; membership must be tested with effective `USAGE`, not `MEMBER` alone.

**System-policy limit:** an all-row system policy is intentionally powerful for that identity, even though it is not `BYPASSRLS`. Its safety comes from a separate credential, no user-role membership, server-only use, limited command grants, narrow internal entry points, and tests proving routes perform authorization before system queries. If that boundary cannot be maintained, split the system identity by purpose rather than weakening user policies.

## 3. Resolve special paths before final SQL

### Guest carts

Preserve both existing possession transports. Cookie requests use the verified `commerce_guest_session` value; API requests can use the bearer-like `X-Cart-Id` without cookies. Add a server-validated transaction context for the exact guest cart ID (or equivalent policy design) whose cart predicate also requires `user_id IS NULL`. `cart_items` follows the parent. When merging, bind the transaction to the authenticated user and exactly that guest cart; attach/clear state atomically. Do not let an old guest context read a cart after account attachment.

### Guest order proof

Current confirmation and download code reads an order/deliverable candidate before validating the signed proof. Change the proof helper to validate the signature/expiry and return the signed order ID first. Confirmation then queries by that ID and checks it matches the requested order number. Download queries by deliverable ID constrained to a verified proof order ID (or authenticated owner). Guest proof must never become a listing or arbitrary order-number lookup capability.

Guest checkout inserts a nullable-owner order and its item snapshots through the system identity only from the checkout service after server validation, server-calculated totals, and existing consent checks. There is no guest order read policy in the baseline.

### Session bootstrap

After HMAC verification, derive the exact stored session ID server-side. Prefer a separate transaction-local session-ID context and a policy permitting only that session row for bootstrap; then derive the user ID from the returned, unexpired row before entering ordinary user scope. Creating a session occurs only after password/registration identity is established. Admin revocation and retention use system operations with explicit capability/job boundaries. Never allow a client-supplied session ID to become trusted context.

### Booking availability and collaborator projections

Availability must use a narrow server-only system operation because it reads competing bookings across customers; user-scoped RLS would otherwise hide conflicts. Its bookings query should select only collaborator ID, time range, and status, then return only computed slots. The local first slice now makes that projection and makes explicitly selected collaborators pass the same schedule/collision revalidation as auto-assignment (the explicit path previously skipped it). Keep collaborator order/booking DTO projections and tests that monetary or private fields never appear. System table access does not replace these projections. The current availability and reservation functions still use global `db`; split the cross-customer read from owner-scoped reservation insertion before RLS activation. Journaled migration 0021 now adds a database exclusion constraint, and concurrent integration tests prove one of two overlapping inserts is rejected. Before any production rollout, verify `btree_gist` support, inspect existing rows for invalid/overlapping windows, and measure lock/build time and write overhead on a representative staging dataset.

## 4. Application change sequence

### Initial local safety slice (pre-RLS)

- The booking availability query now selects only collaborator ID, scheduled start/end, and status from `bookings`, filters to conflict-bearing `pending`/`confirmed` rows in SQL, and excludes inactive collaborators in the join.
- Explicitly selected collaborators undergo schedule/collision revalidation; inactive collaborators are excluded even if their profiles accept bookings. Invalid and zero-length booking windows are rejected at the service boundary and by a schema check.
- Contract migration `0021_booking_valid_time_range.sql` adds a positive-window check and a half-open-range GiST exclusion constraint for overlapping `pending`/`confirmed` bookings per collaborator. It preflights existing invalid windows and overlaps before applying; conflict errors are translated to the existing booking-conflict contract in reservation, confirmation, reschedule, admin status, and assignment writes. This is behaviorally a contract change even though it only adds constraints: the migration runner and normal release preflight must keep it out of automatic expand releases. For an existing database with 0021 as the sole pending journal entry, `npm run deploy:booking-0021-cutover` dispatches the guarded application-first release (no migrations), waits for exact-SHA deploy/smoke success, then calls the protected contract workflow. The contract job still requires maintenance mode and a second production approval; only then may it apply 0021. Normal releases, fresh databases, and databases with any other pending migration do not use this exception. Keep writes that activate/reassign bookings out of traffic until the schema cutover is complete. After applying, do not roll back to a build that cannot map the named exclusion violation; use the contract-migration backup/restore procedure if schema rollback is required. The CI disposable database may apply it for verification.
- `withUserRlsContext` stays strict; separate bridge/required APIs have top-level and caller-owned-transaction variants. Caller-owned variants use a savepoint, clear context on success, and restore it on rollback. Role and table catalog checks are combined into one query; bridge mode accepts only the all-seven-tables RLS-disabled state and provides no row isolation. No service uses these helpers yet; booking paths still use global `db`.
- A non-gating local PostgreSQL 16.16 loopback measurement over 50 bridge transactions (after 5 warmups, no-op callback) recorded 2.318 ms median, 2.748 ms p95, and 2.358 ms mean. This includes the helper transaction and context setup/clear; it is not representative of remote staging or production latency.
- The booking availability read must later move to the narrow system executor, while reservation insertion and owner operations move to user-scoped transactions. This slice does not authenticate identities, provision runtime roles, or authorize system access.
- Targeted tests passed on disposable embedded PostgreSQL 16.16: 55 integration tests, including the policy enforcement suite, bridge/required top-level and caller-owned transaction cases, and booking concurrency/boundary checks. All 1,644 unit tests passed; typecheck passed.
- A catalog check confirmed the seven tables still have both `relrowsecurity = false` and `relforcerowsecurity = false`; the staged `docs/migrations/0019_rls_policies.contract.sql` was not applied. Setup followed [`SANDBOX-TOOLCHAINS.md`](../../guides/SANDBOX-TOOLCHAINS.md) §2–3. Rerun integration tests with `DATABASE_URL=postgres://commerce@localhost:5433/commerce DATABASE_URL_UNPOOLED=postgres://commerce@localhost:5433/commerce TEST_DATABASE_URL=postgres://commerce@localhost:5433/commerce npx vitest run tests/integration/rls-context-bridge.test.ts tests/integration/rls-context.test.ts tests/integration/rls-policy-enforcement.test.ts tests/integration/booking-engine.test.ts`.

### Phase 0 — inventory and contract tests (no further behavior change)

**Local Phase 0 evidence:** the protected-table direct-query inventory and transaction-boundary audit are complete for the inspected source. Tests enumerate expected access classes and exact protected-table query counts by entrypoint. The enforcement fixture exercises the staged user policy through a non-owner/non-privileged login and a separate non-owner/non-privileged system test login. Because staged 0019 has no system role or system policy, that fixture's system SELECT policies are created only inside the disposable test database; they are not deployment policy evidence. The inventory does not grant any new role or wire application queries to scoped executors.

- Completed: static query-owner inventory for all seven protected tables. [`tests/fixtures/iss-156-access-inventory.ts`](../../../tests/fixtures/iss-156-access-inventory.ts) lists 79 entrypoint/table records across 34 files; AST tests fail on added/removed protected-table query sites until the access classification is reviewed. Raw SQL scan found no direct application DML/reads by protected table name.
- Completed: tests enumerate expected access classes for each direct protected-table query entrypoint, including mixed user/guest/system and collaborator/system paths.
- Completed: direct supporting-table dependencies for admin/booking/checkout/auth/cart/deliverable/privacy workflows are recorded in the access matrix. Transitive relation and helper dependencies remain called out for exact grant reconciliation before the system executor is wired.
- Completed locally: seven-table enforcement fixture tests separate user and system identities. The user role receives the staged policy grants; a test-only system login gets fixture-only SELECT policies to prove cross-owner reads and no role-assumption path. Both identities are non-owner, non-superuser, non-BYPASSRLS, and non-CREATEROLE. This does **not** establish production system-policy grants; define and review those before Phase 1 executor wiring/cutover.
- Completed: recorded the checkout nested global-`db` call (`OrderService.checkout` → `cartService.clearCart`), checkout/cart transaction propagation gap, non-transactional `CartService.mergeGuestCart`, and booking availability/reservation boundary. Carry the specific rollback, retry, and context checks into the relevant Phase 2 slice tests.
- Remaining before system executor implementation: audit transitive support-table dependencies for every system workflow and reconcile them with the final system privilege matrix. Direct supported table lookups seen in this slice (e.g. `order_addresses`, payment rows, audit logs, inventory, user/session bootstrap) are not all covered by the protected-table AST inventory.

### Phase 1 — database clients and rollout bridge

- Add a server-only system pool configured by a new runtime URL contract (proposed name `DATABASE_SYSTEM_URL`) and validate it is a distinct principal from `DATABASE_URL` and the migration URL. Never expose it to client bundles.
- Introduce explicit typed user/system executor entry points. Avoid exporting a generally available `systemDb` singleton to UI/action code; domain operations should expose narrow methods that authorize then query.
- The context layer now has separate explicit bridge and required entry points. Continue to require app predicates in bridge mode; required mode fails closed unless all seven tables are ENABLE + FORCE and the runtime is a non-owner, non-privileged role. No automatic fallback to an unscoped client is permitted. Still wire the correct entry point at service transaction boundaries and add the system-access counterpart before cutover.
- Existing old code cannot receive traffic after enforcement. The release must activate maintenance, apply the contract, run post-apply checks, and promote the bridge-capable exact-SHA build before serving traffic.

### Phase 2 — refactor paths in bounded groups

1. **Session/auth and context primitives:** user scope, guest-cart scope, verified session bootstrap, scoped executor type, exception/rollback/reuse behavior.
2. **Cart and checkout:** thread the same transaction through cart and order services; test account and guest checkout, idempotency, stock reservation, cart merge/clear, and payment failure retry.
3. **Account reads and customer writes:** orders, bookings, deliverables and account APIs/pages; ensure ownership denials remain 404/non-enumerable as today.
4. **Collaborator/admin paths:** assigned reads remain limited projections; capability-checked status/assignment writes run through system entry points.
5. **Payments, jobs, email hooks, deliverable generation:** system queries are narrow and idempotent; do not keep external provider/storage calls inside long DB transactions.
6. **Privacy and lifecycle:** export, rectification, deletion, retention, session revocation, and legal-hold behavior remain complete and auditable.
7. **Direct routes/pages and final static scan:** no protected-table `db` operation remains without an explicitly classified executor.

### Phase 3 — explicit contract migration runner

- Add a manual-only, allowlisted contract runner for the exact immutable `0019` SQL (revised with the approved grants and role policies). `npm run db:migrate` remains for journaled migrations and must not imply this file was applied.
- Track contract ID and SHA-256 in a contract ledger or equivalent release evidence; refuse an unknown checksum, unexpected prior state, or reapplication with drift.
- Make preflight assert: expand migration 0018 applied; system/user roles exist with expected attributes and memberships; no user-to-system role path; exact policy/grant catalog matches; and the cutover-compatible app SHA is live.
- Exercise apply, failure, retry, and ledger behavior on disposable PostgreSQL 16 and a production-like branch before any authorized target cutover.

### Phase 4 — release and recovery gates

- Confirm exact deployed SHA and runtime role through protected, read-only operator evidence; do not infer from connection-variable names.
- Prove Neon branch snapshot or another approved backup path can be restored. The `pg_dump` fallback as a table-owning non-BYPASSRLS identity is not acceptable after `FORCE`; never use a row-security-filtered partial dump.
- Run all application paths against the actual pooled role in staging after 0019: permitted owner access succeeds; cross-owner reads return zero; invalid writes fail; guest, collaborator, staff, job, webhook, privacy and bootstrap journeys work.
- In the approved maintenance window: backup; verify bridge code; apply contract; run role/policy/permission smoke over the actual pooled endpoints; promote/enable required mode; restore traffic only on complete evidence. Failure means keep maintenance active and execute the documented restore/rollback plan.
- Record residual table coverage and remove the obsolete `commerce_runtime` role only after its exact-SHA retirement has separately been verified.

## 5. Acceptance evidence

- Read/write call-site matrix reviewed and all protected-table calls classified.
- `commerce_app` and `commerce_system` effective role/ownership/membership checks prove non-owner, non-superuser, `NOBYPASSRLS`, and no user-to-system assumption path.
- Unit/integration tests exercise actual helpers plus real seven-table policies under both roles; add operation tests for each grant in §2.
- Account, guest checkout/cart, order proof/download, booking availability, collaborator, admin, payment/webhook, jobs, deliverable generation, export/deletion/retention E2E suites pass.
- The staged contract runner is tested on the exact file hash, with ledger, retry/drift behavior, backup/restore, and maintenance procedure evidence.
- No production cutover, issue closure, or security claim until operator-authorized pooled-role and recovery evidence is attached.
