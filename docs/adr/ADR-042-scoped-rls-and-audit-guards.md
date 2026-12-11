# ADR-042: Staged scoped database access and audit guards

- **Status:** Proposed — partially implemented. Policies, role and grants are
  committed and tested; the application is not wired to them, so enforcement is
  **not active**. Not evidence of a production deployment or launch approval.
- **Date:** 2026-12-09
- **Implementation access-path review:** [`ISS-156-RLS-ACCESS-MATRIX.md`](../planning/issues/ISS-156-RLS-ACCESS-MATRIX.md) (accepted call-site baseline; exact system-role grants and enforcement transition remain subject to implementation evidence).

## Decision

Application authorization remains mandatory. Scoped RLS is intended only to
reduce the effect of accidentally omitted ownership predicates, not to defend
against arbitrary SQL, a stolen runtime credential or a malicious database
owner. PostgreSQL custom settings are writable by the caller. A shared login
that can switch to a privileged role also defeats this boundary.

`withUserRlsContext` is preliminary plumbing, not an authorization entry point.
It requires a verified session-derived UUID, a non-elevated non-owner runtime
identity and forced RLS on all seven target tables. It uses parameterized
transaction-local context, and checks for stale context. A separate
`withUserRlsContextBridge` now permits only the all-seven-tables RLS-disabled
state and rejects partial or enforced states; bridge mode provides no row
isolation, so all existing application predicates remain mandatory. Both helpers
are covered by local integration tests but neither is called by application
paths. Transaction variants accept a caller-owned transaction through a
savepoint, but each service must still propagate and use the scoped transaction.
Forced RLS without compatible policies and a separately verified role would
break guest carts, session bootstrap, workers and old versions. The helpers check
flags and role properties, not the correctness of policies or all privileges,
and cannot prevent a caller from using the global database connection. Do not
enable enforcement on that basis alone.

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

## RLS policies: committed in two migrations, enforced only for `app_rls_runtime`

Issued as an **expand/contract pair**, because the enforcing half is not
additive. Only the expand half is journaled today:

- `drizzle/0018_rls_role_and_helpers.sql` (**expand**, journaled, idx 18)
  creates `app_rls_runtime` (`NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB
NOCREATEROLE`) and defines `app_current_user_id()` /
  `app_current_guest_session()`. It touches no table, so the application cannot
  behave differently after it.
- `docs/migrations/0019_rls_policies.contract.sql` (**contract**,
  `allow-destructive`, deliberately **outside** `drizzle/`) adds the seven
  policies and grants and runs `ENABLE` + `FORCE ROW LEVEL SECURITY`.

Why the contract migration is not journaled: a journaled contract migration makes every normal
release preflight fail (`pending-contract`) and the N-1 check rejects a tag that
adds one, so keeping it in the journal would block all ship-able releases until
the enforcement release is ready — including the release that would deploy the expand migration.
It is published with the enforcement release, applied through the contract
workflow in the same window as the runtime credential switch.

Each table has one `FOR ALL` policy carrying both `USING` and `WITH CHECK`. The
explicit `WITH CHECK` is for clarity, **not** to close a hole: measured on PG19,
PostgreSQL reuses `USING` as the write predicate when `WITH CHECK` is omitted, so
a session for user A inserting a row owned by user B is refused (`42501`) either
way. An earlier draft of this ADR claimed otherwise; that was wrong.
Policies are scoped `TO app_rls_runtime` rather than `PUBLIC`, so future roles
(export, deletion, retention) do not silently inherit row filtering.

### Why the split was necessary: two measured hazards

Both were reproduced on PostgreSQL 19 in this workspace, not reasoned about:

1. **`FORCE` applies to a non-superuser table owner.** With `ENABLE` alone the
   owner still sees every row; after `FORCE`, a non-superuser owner with no
   context sees **zero rows** and its `INSERT` fails `42501`. Only a superuser or
   a `BYPASSRLS` role escapes. So "the app connects as the owner, therefore the
   migration is inert" is **false** for the ordinary managed-Postgres deployment,
   where the app role owns its tables without those attributes. It happens to be
   true for this repo's local superuser, which is exactly the kind of accident
   that makes a local green run misleading.
2. **Policy scoping cuts both ways.** A policy `TO app_rls_runtime` gives any
   _other_ role **no access at all** once RLS is on — measured: the same query
   returned 1 row before `ENABLE` and 0 rows after, for a role that held a
   `SELECT` grant. Enabling RLS without matching policies is deny-all, not a
   no-op. This matters because `scripts/check-env-contract.ts` already requires
   `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to have **different usernames**, so
   the runtime credential may well be neither the owner nor `app_rls_runtime`.

The deployment therefore has to satisfy one of two states before 0019 is applied:

1. **Inheritance.** The runtime login inherits from `app_rls_runtime`. Policies
   and grants stay as written; the operational step is
   `GRANT app_rls_runtime TO <runtime_login> WITH INHERIT TRUE`.
2. **Retarget.** The runtime login is named by the policies and grants instead:
   replace `TO app_rls_runtime` in each `CREATE POLICY` with the real login (or
   a role it inherits), and re-issue the grants against it. This is the safer
   option when the operator cannot or will not grant role membership, and it
   removes the inheritance question entirely — at the cost that the committed
   file no longer describes production, so the retarget must be captured as a
   reviewed change rather than a manual edit applied at cutover.

Neither is verified here, and neither can be until the hosted role is inspected.
Whichever is chosen, the check is the same: through the actual pooled credential,
a permitted read succeeds and a cross-tenant read returns zero rows.

**Membership alone is not enough, and this is a real cutover trap.** Measured on
PG19: a login granted the role `WITH INHERIT FALSE` reports
`pg_has_role(current_user, 'app_rls_runtime', 'MEMBER') = true` and still gets
`42501` on a table its role was granted. A cutover check written against
`MEMBER` would therefore pass while the application had lost every privilege.
The fixture in this repository creates its own login with default inheritance, so
a green fixture run cannot catch this either. The enforcement release must check
`pg_has_role(..., 'USAGE')`, or simply prove a read through the actual pooled
login, and it must decide explicitly whether to grant effective membership or to
retarget the policies and grants.

### Decisions the policies encode

- **Guest orders are not visible under enforcement.** `orders.user_id` can be
  NULL for guest checkout, and the guest path proves possession with an
  application-signed token, not a database predicate. There is no column to key a
  safe guest policy on, so the owner-visible arm requires a non-NULL `user_id`
  and guest order pages must use the system context.
- **Guest carts are addressable without a user**, via a separate
  `app.guest_session_id` context and the opaque session id. The guest arm also
  requires `user_id IS NULL`: without it, a holder of the guest session id could
  reach a cart that has since been attached to an account, and the schema permits
  such a mixed row even though current code does not create one. A signed-in user
  cannot reach a guest cart by guessing its id, one guest cannot read another's
  cart, and an account-owned cart stays closed to its old guest session; all
  three are tested.
- **Legacy deliverables with `user_id IS NULL`** stay reachable through their
  order's owner (ACCOUNT-AUDIT U-C05). Without that arm they would become
  permanently invisible to their rightful owner — a data-loss bug wearing a
  security fix's clothes.
- **No `DELETE` grant on `orders`.** Cancellation is a status change; a grant
  would make accidental hard deletion possible.
- **Collaborator reads mirror the parent order; collaborator writes do not.**
  `orders`, `bookings` and `order_items` use owner-or-assigned arms on the read
  side, because the collaborator projection returns the order _with its line
  items_ — an owner-only predicate yields `items: []`, a silently wrong answer.
  **Writes are owner-only on all three.**
- **RLS cannot separate "may edit status" from "may edit ownership", so it does
  not try.** A collaborator write arm was implemented and measured: because
  `WITH CHECK` evaluates the proposed row, an arm requiring only "the caller's
  own assignment is intact" also accepted
  `UPDATE orders SET user_id = <collaborator>` — the collaborator took the order.
  Reading the pre-statement row to forbid that fails too: a `STABLE SECURITY
DEFINER` helper called from `WITH CHECK` still observes the new row, and a
  plain self-subquery raises `infinite recursion detected in policy`. Row
  security decides rows, not columns. Collaborator status changes are therefore
  **not expressible** here; they belong to an application-authorized path in the
  system context, and that is follow-up work. The test asserts the honest
  contract: a collaborator `UPDATE` affects zero rows.
- **RLS filters rows, not columns.** A collaborator who can read an assigned
  booking reads every column of it, including financial fields. Sensitive
  projections remain an application and grants concern. The policy does not and
  cannot fix that.

### What the tests prove

`tests/integration/rls-policy-enforcement.test.ts` (42 tests) runs as a real
`NOSUPERUSER NOBYPASSRLS` login that owns none of the seven tables, against a
disposable database migrated through `0018` and then the staged `0019` file. The
login holds **no direct grants** — every privilege and policy arrives through
membership in `app_rls_runtime`, which is how the deployment is expected to work
and which means a missing `GRANT` in the migration fails the suite instead of
being masked by fixture grants. It asserts role
and table properties first — owner, forced RLS, no BYPASSRLS — because a single
privileged attribute would make every later assertion vacuous. Then: cross-tenant
reads return zero rows for all seven tables; cross-tenant inserts and updates are
refused; children cannot be moved to another owner; the assigned collaborator
reads the order **and its line items** (read-only: the `SELECT` policy carries
the collaborator arm, and no test grants a collaborator an UPDATE, so none is
claimed); a
deliverable cannot claim an owner who does not own the parent order; guest
possession works and does not leak, and does not reach a cart attached to an
account; legacy NULL-user deliverables resolve through the order; missing, malformed and stale
context all fail closed; context does not survive a commit onto a reused pooled
connection, does not survive a rollback, and concurrent scopes stay separate.
The final "owner still sees everything" assertion uses the fixture's privileged
connection, so it proves the _fixture_ is unaffected — it is not a guard for a
non-superuser application owner, which the suite's owner probe shows FORCE does
restrict.

The suite was checked against the bug: making `orders`' `USING` `true` fails six
tests. A passing run therefore reflects enforcement, not a decorative policy.

### Two defects the tests found in the first draft

1. **A malformed context raised instead of filtering.** The first helper was
   `NULLIF(current_setting(...))::uuid`, which throws `invalid input syntax for
type uuid` for any non-UUID value. One bad context would then 500 every query
   rather than return nothing — the opposite of failing closed. The helper now
   validates with a regex and returns NULL, which the policy treats as no match.
2. **`bookings.collaborator_id` is `NOT NULL`.** The policy was written as if a
   booking might have no collaborator. That does not change the policy, but it
   changes what "assigned collaborator" means: every booking has one, so the
   collaborator arm is always a live access path and is tested as such.

### Regression evidence

`npm run test:integration` is 64 files / 387 tests green against a local
PostgreSQL with the expand migration applied. Nine of those suites need Mailpit
and MinIO, which this sandbox has no container runtime for; they were run against
a local S3-compatible endpoint and a Mailpit-compatible HTTP stub instead, and
pass. That substitution exercises the application's real client code paths
through the same URLs, but it is **not** a substitute for running them against
the compose services in CI, which is where their green result matters.

### Coverage is seven tables, not all customer data

Issue #77 names seven ownership-bearing tables, and that is what this migration
covers. It is **not** every table holding customer data. Still unprotected after
it: `order_addresses` (shipping PII, read by the collaborator projection),
`payments`, `contact_messages`, `newsletter_subscribers`, `privacy_requests`,
`account_deletion_requests`, `email_verification_tokens` and the
`collaborator_*` tables. Cross-tenant reads against those remain governed only by
application predicates. Extending coverage is follow-up work.

### FORCE breaks the logical backup unless the dump identity bypasses RLS

`scripts/deploy/backup.ts` prefers a Neon branch (a storage-level snapshot, which
is unaffected) and falls back to `pg_dump` as `DATABASE_URL_UNPOOLED` — the
migration identity, which owns these tables. `pg_dump` sets
`row_security = off` deliberately so a backup either captures every row or fails
loudly. After `FORCE`, a non-superuser owner is subject to the policies, so that
dump **aborts**: `query would be affected by row-level security policy`.
Not a defect in this migration, but a release-blocking interaction with it: the
release requires a verified backup _before_ applying migrations, and if the Neon
path is unavailable the fallback it depends on is the one that now fails.

The fix is a dedicated backup identity with `BYPASSRLS` (or relying on the branch
snapshot and saying so), validated by _restoring_ before cutover. `pg_dump
--enable-row-security` must not be used: it exits 0 with a silently incomplete
dump. Both preconditions are recorded in the contract migration.

### The fixture suite is regression coverage, not deployment evidence

`tests/integration/rls-policy-enforcement.test.ts` refuses hosted targets, always
creates a disposable database, and creates its own login with default
inheritance. A green run therefore says the _policy shapes_ do what this ADR
says. It cannot say that the deployed login works: it cannot see a login that is
a member of `app_rls_runtime` without inheriting its grants, and it cannot see one
that bypasses RLS. The cutover check has to run through the actual pooled
credential on the real target (permitted read succeeds, cross-tenant read returns
zero rows, `pg_has_role(...,'USAGE')` is true) before traffic is restored.

### Still not verified

Not proven here, and not to be claimed: that the production runtime role is
non-owner, non-BYPASSRLS, or a member of `app_rls_runtime`; that Neon's pooler
preserves transaction-local settings as tested (it is PgBouncer in transaction
mode, and `SET LOCAL` semantics there deserve a hosted check); that the four
ownership services are scoped; TLS identity verification; and old/new version
compatibility during any future switch. Because the policies are role-scoped,
their behavior for the deployed role is a deployment fact, not a repository fact.

## Verification and limitations

Isolated PostgreSQL integration tests create and discard their own database and
roles, including a non-superuser audit-table owner and runtime login. They check
append, tamper and FK behavior, plus scoped transactions, stale/invalid context,
rollback and parallel user isolation. They do not prove provider role support,
Neon pooling, production grants, TLS identity verification, actual policy
coverage, independent audit export, retention or production readiness. See the
[remediation plan](../planning/DATABASE-SECURITY-REMEDIATION-PLAN.md) and
[role inventory](../security/DATABASE-ROLE-INVENTORY.md).
