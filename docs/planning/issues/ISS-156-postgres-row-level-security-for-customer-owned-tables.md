# ISS-156: Postgres row-level security for customer-owned tables

- **Issue**: ISS-156
- **Status**: Ready (planning complete; implementation not started)
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P1 — `security`, `database`
- **Subsystem**: `src/infrastructure/db/{schema.ts,client.ts}`, new `drizzle/0009_rls.sql`, `src/modules/**` query helpers, `tests/integration/rls.test.ts`
- **GitHub**: — (not yet created; run `gh issue create` then add the number here)
- **Depends on**: none
- **Blocks**: ISS-142 (authorization hardening) benefits; ISS-160 (dependency upgrade) reduces urgency
- **Source**: `docs/planning/GLOBAL-AUDIT.md` (canonical cross-references preserved)

## Problem

GLOBAL-AUDIT **G-A01**: there is no database-level authorization. `grep enableRowLevelSecurity|CREATE POLICY` over `schema.ts` and all migrations returns nothing — every ownership rule lives in application code (`orders.userId === session.userId`, collaborator scoping, deliverable ownership). Three consequences:

| Risk | Consequence |
| --- | --- |
| One missed `WHERE` | A future query returns another customer's orders; no backstop exists |
| drizzle-orm SQLi advisory (ISS-160) | An injection reaches every row in every table |
| Leaked credential / runaway script | Read access to all PII until the credential is rotated |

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

- [ ] `withUserContext` / `withSystemContext` exist and are used by the 4 ownership services.
- [ ] RLS enabled + forced on the 7 tables, policies committed in a `-- migration-phase: expand` migration.
- [ ] Integration tests prove cross-tenant reads return zero rows for each table.
- [ ] Admin/owner paths still work end-to-end (E2E admin + account specs green).
- [ ] `docs/domains/identity-auth.md` documents the two contexts and when to use each.

## Verification level

Integration (real Postgres) + E2E

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field above.
2. `npx tsx scripts/sync-issue-plans.ts ISS-156 --dry-run` → review the diff.
3. `npx tsx scripts/sync-issue-plans.ts ISS-156 --apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
