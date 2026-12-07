# ISS-124: Owner role, owner-only governance, and Vercel-safe owner bootstrap

- **Issue**: ISS-124
- **Status**: Done — owner role, owner-only governance, and the Vercel-safe bootstrap shipped; CI green (PR [#64](https://github.com/jtanori/com/pull/64)). Two evidence items were waived by the owner on 2026-12-06 — see §Owner waiver below.
- **Epic**: `EPIC-012`
- **Priority**: P0 (Critical) — `security`, `authorization`, `operations`
- **Subsystem**: `src/modules/auth/permissions.ts`, `src/modules/authorization/guards.ts`,
  `src/modules/identity/*`, `src/app/actions/portal.ts`, `src/app/actions/auth.ts`,
  `src/app/[locale]/admin/**`, `src/infrastructure/db/schema.ts`
- **GitHub**: #51 — https://github.com/jtanori/com/issues/51
- **Depends on**: ISS-123
- **Blocks**: ISS-125, ISS-126, ISS-127

## Problem & audit evidence

The role model is `customer | collaborator | admin` (`src/modules/auth/permissions.ts`).
There is no owner role, no owner-only capability, and no way to distinguish the merchant
owner from an administrative employee.

| Evidence                                      | Current behavior                                                                                                         | Risk                                                                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `src/modules/auth/permissions.ts`             | `admin` has `users:manage`                                                                                               | An admin can assign any existing role. Once `owner` exists, an admin could promote themselves unless explicitly blocked. |
| `src/app/actions/portal.ts:42-53`             | `updateUserRoleAction` trusts `formData.get("role")` and updates the target                                              | Target-role input must be validated; actor role must come from the session, never the payload.                           |
| `src/app/[locale]/admin/users/page.tsx:52-60` | Role `<select>` lists customer/collaborator/admin                                                                        | No owner option; no protection for owner rows.                                                                           |
| `src/modules/authorization/guards.ts:29-31`   | `assertAdmin` requires exactly `"admin"`                                                                                 | An owner would be rejected by guards that should treat owner as staff.                                                   |
| Multiple files                                | Hard-coded `role === "admin"` checks (admin layout, account page, header, spec routes, order/booking/deliverable checks) | Adding `owner` without refactoring these would lock the owner out of financial data and admin routes.                    |
| No `admin_audit_log`                          | Role changes leave no durable trail                                                                                      | No evidence of who promoted/demoted whom.                                                                                |
| No Vercel-safe bootstrap                      | A CLI script would require a terminal and direct DB access                                                               | The operator may not have shell access on Vercel.                                                                        |
| `docs/security/SECURITY.md`                   | Claims the admin layout trusts cookie JSON                                                                               | The code actually calls `getCurrentUser()` and joins `sessions` + `users`; the doc is stale and must be corrected.       |
| `docs/security/SECURITY.md:10`                | Session cookie documented as a 7-day expiry                                                                              | Second stale claim: `SESSION_TTL_MS` is 30 days (`src/modules/identity/service.ts`); correct in the same pass.           |

## Security invariant: the auth authority resolves the role

This issue makes the following invariant explicit and testable:

- The actor’s identity and role are resolved server-side from the authenticated session
  joined to `users` (`getCurrentUser()` for cookie sessions,
  `getUserForSessionToken()` for Bearer sessions).
- A role is **never** read from a request body, form field, cookie payload, header, JWT
  claim, `NEXT_PUBLIC_*` value, or client state.
- The only role-like value accepted from a form is the **target** role in the
  user-management action. It is data to be validated against an allowlist and the
  actor’s capabilities; it never authorizes the actor.
- Public registration always creates `customer`. The registration API does not accept a
  role. `registerUser()` must not expose `owner` to callers outside trusted seed/CLI
  code.
- Admin UI hiding is a convenience only; every server action and route handler re-checks
  the capability.

## Scope

### A. Role and capability model

1. Extend `UserRole` to `"customer" | "collaborator" | "admin" | "owner"`.
2. Add capabilities:
   - `legal:manage` — edit/publish legal settings and documents.
   - `owners:manage` — assign/revoke owner and modify owner rows.
3. `owner` inherits every `admin` capability plus the two owner capabilities.
4. Add `isStaff(role)` (admin or owner) and `assertStaff(user)`.
5. Replace hard-coded `role === "admin"` checks with capability or staff checks where
   the intent is “administrative staff”, including:
   - `src/app/[locale]/admin/layout.tsx`
   - `src/app/[locale]/account/page.tsx`
   - `src/components/layout/header.tsx`
   - `src/components/account/account-popover.tsx`
   - `src/app/actions/auth.ts` login redirect
   - `src/app/spec/route.ts`, `src/app/spec/agent/route.ts`
   - order/booking/deliverable ownership checks that currently allow admin
   - `src/modules/booking/state-machine.ts`
   - `src/modules/collaborators/service.ts`
   - `src/app/[locale]/admin/my-sessions/page.tsx`
   - `src/app/api/v1/**` role checks: `account/bookings/[bookingNumber]/cancel`,
     `account/bookings/[bookingNumber]/reschedule`,
     `account/deliverables/[id]/download`,
     `admin/orders/[orderNumber]/cancel`,
     `admin/orders/[orderNumber]/fulfill` (gates `includeMoney`),
     `admin/sessions/[bookingNumber]`
   - assignee filters in `src/app/[locale]/admin/orders/page.tsx` and
     `src/app/[locale]/admin/orders/[orderNumber]/page.tsx`
     (`inArray(users.role, ["collaborator", "admin"])`) must include `owner`

   Note: `src/components/layout/header.tsx` and
   `src/components/account/account-popover.tsx` both contain a redundant duplicate
   `|| user.role === "collaborator"` clause; collapse it while replacing the checks.

6. Keep collaborator revenue opacity: `can(role, "orders:view_all")` is true for
   admin/owner, false for collaborator. Do not replace it with `isStaff`.
7. Add a `users.role` check constraint for the four allowed values.

### B. Owner governance

1. Only an actor with `owners:manage` may:
   - assign `owner`,
   - revoke `owner`,
   - change any field on an owner row.
2. An admin with `users:manage` may manage customers, collaborators, and admins, but
   must not modify an owner row at all — not even to demote it to admin.
3. The last active owner cannot be demoted, deactivated, or deleted.
4. Owner mutations run in a transaction that locks a dedicated `app_settings` row
   (`owner_governance`) with `SELECT ... FOR UPDATE`, then re-checks the owner count
   before writing. This prevents concurrent demotions from reaching zero owners.
5. Every role/owner change writes an `admin_audit_log` row with actor, action, target,
   before/after, and timestamp.
6. `admin_audit_log` is append-only at the application level; no update/delete action is
   exposed. Optional database trigger hardening is recorded as a follow-up.

### C. Schema foundation

Add:

```
app_settings
  key varchar primary key
  value jsonb not null
  updated_at timestamptz not null default now()

admin_audit_log
  id uuid primary key default gen_random_uuid()
  actor_user_id uuid references users(id) on delete set null
  action varchar(100) not null
  entity_type varchar(100) not null
  entity_id varchar(255)
  before jsonb
  after jsonb
  created_at timestamptz not null default now()
```

Seed `app_settings('owner_governance', '{}')` idempotently so the lock row always exists.
Use additive migrations only (ISS-123 policy).

### D. Vercel-safe owner bootstrap

Primary path: **one-time in-app claim**.

1. Route: `/[locale]/owner-setup` (outside `/admin`, so the admin guard does not block a
   signed-in customer/admin before an owner exists). Mark it `noindex`.
2. Required environment:
   - `OWNER_SETUP_TOKEN` — 32+ random bytes, e.g. `openssl rand -base64 32`.
   - `OWNER_SETUP_EMAIL` — optional but recommended; only this email may claim.
3. Preconditions:
   - the user is authenticated,
   - no owner exists (`count(users where role='owner') === 0`),
   - `OWNER_SETUP_TOKEN` is configured.
4. POST server action:
   - re-check authentication and the zero-owner invariant,
   - rate-limit attempts by user id and IP,
   - compare the submitted token to `OWNER_SETUP_TOKEN` using SHA-256 digests and
     `timingSafeEqual`,
   - if `OWNER_SETUP_EMAIL` is set, require a case-insensitive email match,
   - open a transaction, lock `app_settings('owner_governance')` with `FOR UPDATE`,
     re-check the owner count, promote the user, and write
     `admin_audit_log(action='owner.bootstrap')`,
   - revalidate admin paths and redirect to `/[locale]/admin`.
5. Once an owner exists, the route returns 404 and the token is inert. The operator
   removes `OWNER_SETUP_TOKEN` from Vercel and redeploys.
6. The page explains the CLI fallback when the token is unset.

Secondary path: **CLI** for local/CI/operators with direct DB access.

- `scripts/promote-owner.ts <email> --confirm`.
- Uses `migrationDatabaseUrl()` (ISS-123).
- Verifies the user exists and is active.
- Idempotent; refuses to demote the last owner; writes an audit row with a system actor.
- Never accepts or creates a password.

Break-glass: document a single Neon SQL editor transaction in
`docs/operations/OPERATIONS.md` for the case where the app route is unavailable. It must
lock the governance row, re-check the owner count, update the role, and insert the audit
row.

### E. Admin UI

1. `/[locale]/admin/users`:
   - show the `owner` badge,
   - show the `owner` option only to an actor with `owners:manage`,
   - render owner rows as read-only for admins,
   - keep server-side guards even if the UI is bypassed.
2. Admin navigation:
   - owner sees all admin links,
   - owner-only legal/compliance links are added by ISS-126,
   - collaborator links remain unchanged.
3. Login redirect sends owner to `/[locale]/admin`.

### F. Seed and development

1. `npm run db:seed` creates `owner@commerce.local` with a documented development
   password, idempotently.
2. Production never runs the development seed; the owner is created by the claim flow or
   CLI.
3. `OWNER_SETUP_TOKEN` and `OWNER_SETUP_EMAIL` are documented in `.env.example`.

## Out of scope

- Enforcing MFA enrollment for the owner before accessing legal settings (recommended
  follow-up after production).
- PostgreSQL RLS (after-production review; ADR-032).
- Multiple-owner management UI beyond role assignment; the model supports multiple
  owners, but v1 only needs the owner to assign/revoke.
- A full user lifecycle (invitations, password reset) beyond the existing registration
  and admin role management.

## Expected behavior

- A customer cannot become owner by posting `role=owner` to any form or API.
- An admin cannot promote themselves or anyone else to owner.
- An owner can promote another user to owner and can demote an owner only when another
  active owner remains.
- The first owner can be established on Vercel without a terminal by setting a token,
  registering, and visiting the claim page.
- After the first owner exists, the claim route is inert.

## Acceptance criteria

- [ ] **OWN-AC-01**: `owner` has every `admin` capability plus `legal:manage` and
      `owners:manage`; `admin` lacks both owner capabilities. Unit matrix test.
- [ ] **OWN-AC-02**: A forged `role=owner` field on registration, profile, checkout, or
      any non-user-management action cannot change the actor’s role or authorize an
      action. Integration test.
- [ ] **OWN-AC-03**: The actor’s role is resolved from the session/DB; a tampered cookie
      or request header claiming owner does not grant owner access. Integration test.
- [ ] **OWN-AC-04**: An admin cannot promote to owner, demote an owner, deactivate an
      owner, or edit an owner row. Server action returns forbidden/no-op; audit records
      the attempt if appropriate.
- [ ] **OWN-AC-05**: An owner can assign and revoke owner; the last active owner cannot
      be demoted or deactivated. Concurrent demotion attempts cannot reach zero owners.
- [ ] **OWN-AC-06**: The claim route works with a valid token and matching email; rejects
      a wrong token, a mismatched email, an unauthenticated request, and any request
      after an owner exists; is rate-limited; writes an audit row.
- [ ] **OWN-AC-07**: The CLI promotes an existing active user idempotently, writes an
      audit row, and refuses to demote the last owner.
- [ ] **OWN-AC-08**: Every role/owner change writes `admin_audit_log` with actor,
      action, target, before/after, and timestamp.
- [ ] **OWN-AC-09**: Owner can access admin routes and financial order fields; a
      collaborator still receives no monetary fields.
- [ ] **OWN-AC-10**: `users.role` rejects values outside the four allowed roles.
- [ ] **OWN-AC-11**: `docs/security/SECURITY.md` no longer claims cookie JSON is trusted,
      no longer claims a 7-day session expiry (`SESSION_TTL_MS` is 30 days), and documents
      owner governance and the auth-authority invariant.
- [ ] **OWN-AC-12**: Development seed creates an owner idempotently; production seed
      creates no users.

## Security considerations

- Treat `OWNER_SETUP_TOKEN` as a production secret: never log it, never expose it to the
  client, never commit it.
- Use SHA-256 + `timingSafeEqual`; do not compare with `===`.
- Rate-limit the claim route and record failures without logging the token.
- The claim route must be disabled by the zero-owner invariant, not only by a UI flag.
- The last-owner check must be inside the transaction/lock; a pre-check outside the
  transaction is race-prone.
- Do not let an admin modify owner rows through a different action (deactivate, delete,
  password reset) without the same owner guard.
- Keep collaborator revenue opacity intact when replacing `role === "admin"` checks.
- Audit rows may contain emails; do not log full request bodies or tokens.

## Test requirements

- Unit:
  - permission matrix (owner superset, admin lacks owner capabilities),
  - owner transition validator (last owner, admin→owner, owner→admin),
  - claim token comparison and email match.
- Integration (real PostgreSQL + real session):
  - owner claim happy path, wrong token, wrong email, owner-exists, unauthenticated,
  - admin escalation attempts,
  - concurrent last-owner demotion,
  - audit rows,
  - owner access to admin/financial data; collaborator opacity,
  - CLI promote idempotency and last-owner refusal.
- Static:
  - grep for `role === "admin"` in server authorization paths; every remaining use must
    be intentional and documented.
  - no `role` read from `formData` outside the target-role validation.
- CI: `bash scripts/verify.sh`.

## Verification

```bash
npx vitest run tests/unit/permissions.test.ts tests/unit/owner-governance.test.ts
npx vitest run tests/integration/owner-bootstrap.test.ts tests/integration/admin-rbac.test.ts
npx tsx scripts/promote-owner.ts owner@example.com --confirm  # local only
bash scripts/verify.sh
```

## Required evidence

- Unit/integration output with test names and pass counts.
- A recorded forged-role attempt showing no escalation.
- A recorded concurrent last-owner demotion showing one succeeds and one is rejected.
- Claim-route screenshots or HTTP traces for success and rejection paths (no token in
  the trace).
- Audit row queries showing actor/action/before/after.
- CI run URL with all six gates green.

## Documentation updates (ADR-030)

| File                                                    | Change                                                                                        |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `docs/security/SECURITY.md`                             | owner role, auth-authority invariant, correct cookie claim, session-TTL correction, bootstrap |
| `docs/domains/identity-auth.md`                         | roles, capabilities, owner governance                                                         |
| `README.md`                                             | owner bootstrap and role model                                                                |
| `.env.example`                                          | `OWNER_SETUP_TOKEN`, `OWNER_SETUP_EMAIL`                                                      |
| `docs/operations/OPERATIONS.md`                         | claim flow, CLI, break-glass SQL                                                              |
| `docs/adr/ADR-005-authorization-rbac.md`                | owner role + role-source-of-truth                                                             |
| `docs/adr/ADR-032-legal-data-model-owner-governance.md` | cross-reference                                                                               |

## Execution isolation (ISS-112)

Use a dedicated worktree/branch off `main`. Serialize `bash scripts/verify.sh` and any
dev server if another agent is running (shared Docker ports and Playwright port 3000).

## Progress (2026-12-04)

Implemented:

- **§A**: `owner` role + `legal:manage`/`owners:manage`; owner inherits admin; `isStaff`,
  `isOwner`, `assertStaff`; hard-coded admin checks replaced across layout, account/header,
  login redirect, spec routes, booking/collaborator/API ownership checks, assignee filters.
- **§B**: owner-only role changes; admins blocked from owner rows; last-owner protection;
  `app_settings('owner_governance')` `FOR UPDATE` lock; `admin_audit_log` rows for changes and
  denied attempts.
- **§C**: `app_settings`, `admin_audit_log`, and `users_role_check`; migration
  `0006_owner_governance.sql` with `-- migration-phase: expand` and the governance row seed.
- **§D**: `/[locale]/owner-setup` claim page + action with SHA-256/`timingSafeEqual`, optional
  email match, rate limiting, zero-owner re-check, audit; `scripts/promote-owner.ts` CLI on the
  direct URL; break-glass SQL in `OPERATIONS.md`.
- **§E**: owner badge; owner option only for `owners:manage`; owner rows read-only for admins;
  owner sees all admin navigation.
- **§F**: `owner@commerce.local` (integration seed) and `owner@example.com` (E2E seed);
  production seed guard; `.env.example` owner variables.

Verification evidence (2026-12-04):

- PR #64 CI green: https://github.com/jtanori/com/actions/runs/47385299957
  (`Full System Verification` + GitGuardian).
- `npm run typecheck` passed during development.
- 57 targeted unit/integration tests passed, including owner governance, claim, forged-role
  registration, seeded users, auth, maintenance, and headless middleware.
- Integration coverage records: admin→owner denial, owner→owner success, last-owner refusal,
  concurrent demotion serialization, claim success/rejections, and audit rows.
- `scripts/promote-owner.ts` local promote → idempotent no-op → demote sequence recorded.
- `check-migration-safety` with the local DB reports all 7 migrations applied.
- `npm run db:generate` reports no schema drift.

Still pending before Done:

- Claim-route screenshots/HTTP traces for the success and rejection paths (integration tests
  cover the service, but the spec asks for a recorded route trace).
- Optional E2E coverage for the owner claim page.

## Owner waiver (2026-12-06)

The completion checklist above has eleven unticked boxes. This section does not tick them:
it records that the owner closed #51 knowing two evidence items from §Required evidence were
never captured.

**What is waived.** Exactly two items:

1. _Claim-route screenshots or HTTP traces for the success and rejection paths._
2. _Optional E2E coverage for the owner claim page._

Everything else in §Required evidence is attached. Located here so it can be checked
without hunting:

| Required evidence                      | Where it is                                                                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Forged-role attempt, no escalation     | `tests/integration/admin-rbac.test.ts` — "forged role cannot escalate (OWN-AC-02)"                                                                           |
| Concurrent last-owner demotion         | `tests/integration/owner-governance.test.ts` — "refuses to demote the last active owner" and "serializes concurrent demotions so at least one owner remains" |
| Audit rows (actor/action/before/after) | `tests/integration/owner-bootstrap.test.ts:133-134` reads `admin_audit_log` by `entityId`; same table asserted in `owner-governance.test.ts`                 |
| Unit/integration pass counts           | §Progress, 2026-12-04 record                                                                                                                                 |
| CI run URL                             | PR [#64](https://github.com/jtanori/com/pull/64) — run 47385299957                                                                                           |

**What stands in for the traces — corrected 2026-12-06.** An earlier revision of this
section said the tests cover the claim _route handler_. They do not, and that claim is
withdrawn:

- `tests/unit/owner-claim.test.ts` calls `claimOwnership` **directly**, as a function.
- `tests/integration/owner-bootstrap.test.ts` also calls `claimOwnership` **directly**,
  against real Postgres — token comparison, email match, zero-owner re-check, audit row.

Neither goes through `/owner-setup`'s route handler and neither makes an HTTP request. So
the waived coverage is **service-level, with no route-level coverage at all**. Anyone
changing the route, the form action, the rate limiter's wiring or the redirect must not
assume these tests would catch it — they would only catch a change to the service beneath.

**What the waiver does not do.** It does not claim the route was traced, and it does not
claim route-level coverage exists. If the claim route is later changed, the missing trace is
a real gap and this waiver no longer covers it.

**Why the boxes stay unticked.** Ticking them would assert a recording nobody made.

## Completion checklist

- [ ] Owner role and capabilities implemented
- [ ] Hard-coded admin checks refactored
- [ ] `app_settings` + `admin_audit_log` migrations added
- [ ] Owner governance and last-owner protection implemented
- [ ] Vercel-safe claim flow implemented and tested
- [ ] CLI implemented and tested
- [ ] Development seed owner added; production seed unchanged
- [ ] Role-source-of-truth invariant tested
- [ ] ADR-030 Doc-Touch Matrix files updated
- [ ] `bash scripts/verify.sh` green (or CI green with documented exception)
- [ ] Status moved to Verification, not Done, until evidence is attached
