# ISS-156 — RLS implementation assessment

**Status: Implemented (unverified) — isolated prototype only; issue remains open.**
The user chose defense in depth against accidentally omitted ownership predicates,
not protection from arbitrary SQL or stolen runtime credentials. Issue
[#77](https://github.com/jtanori/com/issues/77)'s broader threat claims need
explicit revision before closure. The suggested shared runtime connection,
`SET LOCAL ROLE` and caller-settable `app.user_id` can help with the first case,
but cannot establish the latter two claims. No application RLS policies, roles,
or runtime behavior were changed.

## Real PostgreSQL experiment

On 2026-12-09, a newly initialized disposable PostgreSQL 19 cluster was run on
`127.0.0.1:5433`, after checking the port was free. No existing or production
database was used. A test table owned by a separate privileged login held two
synthetic UUIDs. RLS was enabled and forced. A `NOINHERIT` runtime login could
`SET ROLE` to a non-login user role; the latter had a policy based on
`current_setting('app.user_id', true)`. The runtime role also had a permissive
system policy, representing the issue's privileged paths on the same connection.

Within a single transaction the runtime login switched to the scoped role and
set the user context to A. PostgreSQL returned:

```text
A scope: [ '00000000-0000-4000-8000-000000000001' ]
A changes GUC to B: [ '00000000-0000-4000-8000-000000000002' ]
A resets role: [
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002'
]
```

The first line shows useful defense against an accidentally unscoped query;
the second shows that arbitrary SQL on the scoped connection can change the
custom setting; the third shows that `RESET ROLE` restores the login's system
privileges in this role topology. This experiment is not an exploit of the
application and does not establish that an injection exists. A different role
model must be tested independently, but a client that can freely set the trusted
identity cannot by itself authenticate that identity to PostgreSQL.

## Existing behavior the policy must preserve

- `carts.user_id` and `orders.user_id` are nullable: guest carts use
  `guest_session_id`, and guest order access has separate application proof.
  Cart operations delete items and merge/delete guest carts. A user-only policy
  or blanket omission of `DELETE` privileges would break these paths.
- `sessions.user_id` is known only after `inspectSessionToken` looks up the
  session by token. A self-only policy without a separately controlled bootstrap
  path is circular.
- `bookings.collaborator_id` references `users.id`; collaborator access is
  assignment-scoped. Collaborators must never get financial fields. RLS filters
  rows, not columns, so an order-row policy is insufficient for that invariant.
- Deliverables have both `user_id` and a required `order_id`; ownership of
  legacy null-user rows and cross-table policies require explicit tests.
- Workers, webhooks, admin and owner paths use the same global `db` client today.
  A forced-RLS migration without a deployed, authorized context for every path
  could break the old release immediately. Calling this an additive expand
  migration does not make it rollback-compatible. **Confirmed by measurement
  (PG19, 2026-12-09):** after `ENABLE` + `FORCE`, a non-superuser table owner
  with no context reads zero rows and its `INSERT` fails `42501`; and a policy
  scoped `TO app_rls_runtime` denies every other role (1 row before `ENABLE`,
  0 after, for a role holding `SELECT`). The enforcing step is therefore shipped
  as a **contract** migration that the release preflight blocks; only the role
  and helper functions are in the expand phase.
- Runtime uses Neon's transaction-mode pooled endpoint; transaction-local
  identity, pool reuse and nested transactions need real pooling tests. Role
  creation/grants and `BYPASSRLS` availability must be checked against the
  actual provider and least-privilege deployment model.

## Selected direction and remaining work

The chosen boundary is **only defense against accidentally omitted ownership
predicates**. Existing authorization remains mandatory. This is a proposed
change to the issue's broader problem statement, not a claim that the original
SQL-injection or credential-theft risks are solved.

`tests/integration/rls-defense-prototype.test.ts` now exercises an isolated,
local-only disposable database and synthetic table. It checks missing context,
transaction isolation, scoped reads, insert checks, and the deliberately
reproducible identity-spoofing limitation. It requires database- and role-creation
privileges and creates a randomly named test role, deleting it after the
fixture database is dropped. It does not exercise any application table.

Before deployment, specify and validate privileged bootstrap, guest proof,
staff/worker access, column-level collaborator restrictions, and runtime and
migration roles. Stage the rollout without forcing RLS before old and new paths
are compatible. Test rollback, missing/invalid context, write checks, privilege
escape, pool isolation and every guest/staff path on real PostgreSQL and the
actual Neon pooler. The existing issue acceptance criteria—including seven
application tables and end-to-end journeys—remain open.

## Environment baseline

`npm run doctor` reported Docker, `.env.local`, PostgreSQL, Mailpit and MinIO
unavailable; `scripts/setup.sh` stopped at the missing Docker check before
creating configuration or running migrations. `npm ci` completed. The isolated
experiment used embedded PostgreSQL 19, not the production Neon pooler or CI's
PostgreSQL 16. Full app verification and E2E were not run because no application
or schema change was made.
