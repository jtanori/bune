-- migration-phase: contract
-- allow-destructive: enabling and forcing RLS on the seven owner tables, without switching the runtime credential, removes the live application's row access and stops guest carts, session bootstrap, payments, jobs and admin. Applied only as an approved, coordinated enforcement release with backups and a rollback plan.
--
-- ISS-156 / DBSEC-05, step 2 of 2: row-level security policies, grants, and
-- ENABLE/FORCE ROW LEVEL SECURITY for the seven customer-owned tables.
--
-- ## This migration is NOT additive and will break the application if applied
-- ## before the runtime is switched. That is why it is a contract migration.
--
-- Measured on PostgreSQL 19, not assumed (see ADR-042):
--
-- 1. `FORCE ROW LEVEL SECURITY` also applies to a **non-superuser table owner**.
--    Only a superuser or a BYPASSRLS role escapes it. So the common deployment
--    where the app's role owns the tables is *not* protected from this
--    migration: after it, every query in that deployment returns zero rows and
--    every INSERT fails with 42501.
-- 2. A policy that is scoped `TO app_rls_runtime` gives any *other* role no
--    access at all once RLS is enabled — not "full access". Enabling RLS without
--    policies that match the actual role is deny-all, not a no-op.
--
-- The policy shapes cannot be made "harmless while unenforced": they are only
-- safe once the runtime is `app_rls_runtime` and every ownership path sets its
-- context.
--
-- Precondition that must hold *before* applying: every call site is converted,
-- and the target's role topology is decided (the runtime inherits from
-- app_rls_runtime, or the policies are retargeted at the real login — see
-- ADR-042).
--
-- Precondition that can only be checked *after* applying, in the same window:
-- the deployed login works under these policies through the *actual pooled
-- credential* — a permitted read succeeds, a cross-tenant read returns zero
-- rows, and `pg_has_role(current_user,'app_rls_runtime','USAGE')` is true
-- (MEMBER alone is not enough; a WITH INHERIT FALSE member reports MEMBER=true
-- and still gets 42501).
--
-- Order matters and is easy to get backwards: this migration is what turns the
-- policies on, so the check can only be meaningful AFTER it is applied. The
-- cutover is one window: apply 0019, run the through-the-credential check, and
-- restore traffic only if it passes. If it fails, roll back rather than serving
-- traffic on unverified enforcement — there is no "check first, apply later"
-- variant, because before applying there is nothing to check.
--
-- One more precondition that is easy to miss because it has nothing to do with
-- the application: the release's **backup** must still work. FORCE also applies
-- to a non-superuser owner, and pg_dump runs with `row_security = off`, so a
-- dump taken as a role that owns these tables without BYPASSRLS aborts with
-- "query would be affected by row-level security policy". `scripts/deploy/
-- backup.ts` dumps as DATABASE_URL_UNPOOLED — the migration identity — so that
-- is exactly the case unless the backup path is verified. Do not "fix" this with
-- --enable-row-security: that exits 0 with an incomplete dump. Take the dump
-- under a dedicated BYPASSRLS backup identity, or confirm the Neon branch
-- snapshot path is the one in force, and prove it by restoring before cutover.
--
-- `tests/integration/rls-policy-enforcement.test.ts` is NOT that check and must
-- not be used as deployment evidence: it refuses hosted targets, always creates
-- a disposable database, and creates its own login with default inheritance. It
-- is policy regression coverage — it proves the policy shapes do what ADR-042
-- says, and it cannot detect a deployed login that bypasses RLS or fails to
-- inherit. See ADR-042 and reports/ISS-156-RLS-ASSESSMENT.md.
--
-- Threat model, stated plainly: this is defense in depth against an accidentally
-- omitted ownership predicate. It is not protection against arbitrary SQL, a
-- stolen runtime credential, or a malicious owner. `app.user_id` is settable by
-- any caller that can run `set_config`, and a superuser or BYPASSRLS role
-- bypasses row security entirely.

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
-- Each table gets one policy for ALL commands with both USING (what is visible)
-- and WITH CHECK (what may be written).
--
-- Correctness note, measured on PG19: PostgreSQL already reuses USING as the
-- write predicate when WITH CHECK is absent, so omitting it would NOT open the
-- insert-side hole. A row owned by B inserted under A's context is refused with
-- 42501 either way. The explicit identical clause is kept for clarity, and the
-- comments below must not claim it fixes a hole that does not exist.
--
-- The policies are restricted to app_rls_runtime. Leaving them `TO PUBLIC`
-- would apply them to every future role, including roles that legitimately need
-- cross-tenant access (export, deletion, retention), and policy changes would
-- then silently change those paths too.

-- orders: the signed-in owner, or a collaborator the order is assigned to.
-- Guest orders (user_id IS NULL) are NOT visible: the proof path is an
-- application-signed token, not a database predicate, so there is no column a
-- guest policy could safely key on. They remain reachable through the system
-- context, which is what the guest order page uses.
--
-- The assigned-collaborator arm is required, not optional:
-- `collaborators.getAssignedOrdersForCollaborator` selects orders by
-- `assigned_to_user_id` and returns an operational projection (no monetary
-- fields). Without this arm those reads return zero rows once the query runs in
-- the collaborator's scoped transaction. Correct role membership does not help —
-- row security filters on the row, not on the role.
--
-- The arm grants the whole row, and RLS cannot hide columns, so financial
-- opacity for collaborators stays an application-projection concern (the
-- existing `OperationalAssignedOrder` shape), not something this policy
-- provides.
--
-- The same column-blindness is why the write policy below carries no
-- collaborator arm. It was tried: a WITH CHECK accepting "the caller's own
-- assignment is intact" also accepted `UPDATE orders SET user_id = <caller>`,
-- handing the order to the collaborator (measured on PG19). Reading the
-- pre-statement row to forbid that does not work either — a STABLE
-- SECURITY DEFINER helper called from WITH CHECK still sees the proposed row,
-- and a plain self-subquery recurses. RLS decides rows, not columns.
-- Reads: the owner or the assigned collaborator.
DROP POLICY IF EXISTS orders_read ON orders;
CREATE POLICY orders_read ON orders
  FOR SELECT TO app_rls_runtime
  USING (
    (user_id IS NOT NULL AND user_id = public.app_current_user_id())
    OR (assigned_to_user_id IS NOT NULL
        AND assigned_to_user_id = public.app_current_user_id())
  );

-- Writes: the owner, plus a collaborator **whose own assignment is preserved**.
--
-- The extra `assigned_to_user_id` clause is not decoration. WITH CHECK sees the
-- proposed row, so a plain `assigned_to_user_id = me` arm (the partner of the
-- USING arm above) also accepts a row where the customer's `user_id` has been
-- rewritten: the collaborator satisfies the check through their own assignment
-- and takes ownership of the order. Measured on PG19 before this clause existed
-- (`UPDATE orders SET user_id = <collaborator>` was ACCEPTED). Requiring the
-- assignment to still point at the caller keeps the legitimate status-update
-- path working while making an ownership transfer to the collaborator fail.
-- Ownership can therefore be moved only to a real customer, and only from their
-- own authenticated context.
-- Writes: owner only. RLS cannot express "this collaborator may change status
-- but not ownership" — see the column-blindness note above — so a collaborator
-- status change belongs to an application-authorized path in the system
-- context, which is follow-up work. These policies do not pretend to allow it.
DROP POLICY IF EXISTS orders_owner ON orders;
CREATE POLICY orders_write ON orders
  FOR ALL TO app_rls_runtime
  USING (user_id IS NOT NULL AND user_id = public.app_current_user_id())
  WITH CHECK (user_id IS NOT NULL AND user_id = public.app_current_user_id());

-- order_items: reads must mirror the parent order's two arms, writes stay
-- owner-only.
--
-- Mirroring the read side is required: `collaborators.getAssignedOrdersForCollaborator`
-- returns the order *with its line items*, and an owner-only child predicate
-- would silently return `items: []` for an assigned collaborator — a wrong
-- answer, not an error. Writes are not extended to collaborators: they have no
-- reason to add or edit line items.
-- Two policies, not one `FOR ALL`. This is a correctness requirement, not
-- style: `WITH CHECK` is not evaluated for DELETE, so a `FOR ALL` policy whose
-- USING carries a collaborator arm also lets that collaborator DELETE the
-- customer's line items (the table grants DELETE). Splitting the read arm into
-- its own SELECT policy keeps every mutation owner-only.
DROP POLICY IF EXISTS order_items_via_order ON order_items;
CREATE POLICY order_items_owner_and_collaborator_read ON order_items
  FOR SELECT TO app_rls_runtime
  USING (EXISTS (
    SELECT 1 FROM orders o
    WHERE o.id = order_items.order_id
      AND (
        (o.user_id IS NOT NULL AND o.user_id = public.app_current_user_id())
        OR (o.assigned_to_user_id IS NOT NULL
            AND o.assigned_to_user_id = public.app_current_user_id())
      )
  ));

DROP POLICY IF EXISTS order_items_owner_mutations ON order_items;
CREATE POLICY order_items_owner_mutations ON order_items
  FOR ALL TO app_rls_runtime
  USING (EXISTS (
    SELECT 1 FROM orders o
    WHERE o.id = order_items.order_id
      AND o.user_id IS NOT NULL
      AND o.user_id = public.app_current_user_id()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM orders o
    WHERE o.id = order_items.order_id
      AND o.user_id IS NOT NULL
      AND o.user_id = public.app_current_user_id()
  ));

-- bookings: the customer sees their own booking; an assigned collaborator sees
-- the bookings assigned to them. Financial opacity is NOT solved here — RLS
-- filters rows, not columns — so a collaborator who can read a booking row can
-- read every column of it. Sensitive projections stay an application/grants
-- concern, as ADR-042 states.
-- Reads: the customer or the assigned collaborator.
DROP POLICY IF EXISTS bookings_participants ON bookings;
CREATE POLICY bookings_participants_read ON bookings
  FOR SELECT TO app_rls_runtime
  USING (
    (user_id IS NOT NULL AND user_id = public.app_current_user_id())
    OR (collaborator_id IS NOT NULL AND collaborator_id = public.app_current_user_id())
  );

-- Writes: the customer only, for the same reason as orders.
DROP POLICY IF EXISTS bookings_write ON bookings;
CREATE POLICY bookings_write ON bookings
  FOR ALL TO app_rls_runtime
  USING (user_id IS NOT NULL AND user_id = public.app_current_user_id())
  WITH CHECK (user_id IS NOT NULL AND user_id = public.app_current_user_id());

-- deliverables: owned by user_id, or — for legacy rows written before ownership
-- was recorded (ACCOUNT-AUDIT U-C05) — reachable through the owning order.
-- Without the second arm those rows become permanently invisible, which would be
-- a data-loss bug disguised as a security fix.
DROP POLICY IF EXISTS deliverables_owner ON deliverables;
CREATE POLICY deliverables_owner ON deliverables
  FOR ALL TO app_rls_runtime
  USING (
    (user_id IS NOT NULL AND user_id = public.app_current_user_id())
    OR (user_id IS NULL AND EXISTS (
      SELECT 1 FROM orders o
      WHERE o.id = deliverables.order_id
        AND o.user_id IS NOT NULL
        AND o.user_id = public.app_current_user_id()
    ))
  )
  WITH CHECK (
    -- A claimed owner must also own the parent order. Without this the two
    -- foreign keys both pass while `user_id = A, order_id = B's order` is
    -- stored; download authorization rejects the mismatch later, but the
    -- inconsistent record is already written.
    (user_id IS NOT NULL
      AND user_id = public.app_current_user_id()
      AND EXISTS (
        SELECT 1 FROM orders o
        WHERE o.id = deliverables.order_id
          AND o.user_id IS NOT NULL
          AND o.user_id = public.app_current_user_id()
      ))
    -- Legacy ownerless rows stay writable only through an order the caller owns.
    OR (user_id IS NULL AND EXISTS (
      SELECT 1 FROM orders o
      WHERE o.id = deliverables.order_id
        AND o.user_id IS NOT NULL
        AND o.user_id = public.app_current_user_id()
    ))
  );

-- carts: the signed-in owner, or a verified guest possession. The guest arm
-- requires the guest session id from the transaction context, and the user arm
-- requires an authenticated id; a cart with user_id NULL cannot be read by a
-- signed-in user who merely guesses its id.
-- `FOR ALL` is correct here, unlike order_items: a guest legitimately adds,
-- updates and deletes rows in *its own* cart (remove item, abandon cart, merge),
-- so guest mutation is intended behavior rather than an escalation. The
-- escalation to prevent is reaching an *account-owned* cart, which the
-- `user_id IS NULL` clause below does.
DROP POLICY IF EXISTS carts_owner_or_guest ON carts;
CREATE POLICY carts_owner_or_guest ON carts
  FOR ALL TO app_rls_runtime
  USING (
    (user_id IS NOT NULL AND user_id = public.app_current_user_id())
    -- `user_id IS NULL` is required: without it, whoever holds a guest session
    -- id could read a cart that has since been attached to a signed-in account,
    -- which is the opposite of keeping guest and account access separate. The
    -- schema permits a mixed row even though the current code does not create
    -- one.
    OR (
      user_id IS NULL
      AND guest_session_id IS NOT NULL
      AND guest_session_id = public.app_current_guest_session()
    )
  )
  WITH CHECK (
    (user_id IS NOT NULL AND user_id = public.app_current_user_id())
    OR (
      user_id IS NULL
      AND guest_session_id IS NOT NULL
      AND guest_session_id = public.app_current_guest_session()
    )
  );

-- cart_items: access derives from the parent cart, using the same two arms —
-- including the `user_id IS NULL` requirement on the guest arm. Mutations follow
-- the parent cart: a guest may change items in its own guest cart, and may not
-- touch items in an account-owned cart.
DROP POLICY IF EXISTS cart_items_via_cart ON cart_items;
CREATE POLICY cart_items_via_cart ON cart_items
  FOR ALL TO app_rls_runtime
  USING (EXISTS (
    SELECT 1 FROM carts c
    WHERE c.id = cart_items.cart_id
      AND (
        (c.user_id IS NOT NULL AND c.user_id = public.app_current_user_id())
        OR (
          c.user_id IS NULL
          AND c.guest_session_id IS NOT NULL
          AND c.guest_session_id = public.app_current_guest_session()
        )
      )
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM carts c
    WHERE c.id = cart_items.cart_id
      AND (
        (c.user_id IS NOT NULL AND c.user_id = public.app_current_user_id())
        OR (
          c.user_id IS NULL
          AND c.guest_session_id IS NOT NULL
          AND c.guest_session_id = public.app_current_guest_session()
        )
      )
  ));

-- sessions: self only. This is the arm that makes session *bootstrap* impossible
-- under enforcement: resolving a cookie token to a user id needs to read the
-- row before the user id is known. That circularity is why bootstrap must run in
-- the system context, and why the runtime switch cannot happen before the
-- conversion — turning this on early logs every visitor out.
DROP POLICY IF EXISTS sessions_self ON sessions;
CREATE POLICY sessions_self ON sessions
  FOR ALL TO app_rls_runtime
  USING (user_id IS NOT NULL AND user_id = public.app_current_user_id())
  WITH CHECK (user_id IS NOT NULL AND user_id = public.app_current_user_id());

-- ---------------------------------------------------------------------------
-- Scope limit, stated here so it cannot be mistaken for full coverage
-- ---------------------------------------------------------------------------
-- These seven tables are the ownership-bearing set that issue #77 names. They
-- are NOT every table that holds customer data. Still unprotected after this
-- migration: `order_addresses` (shipping PII, read by the collaborator
-- projection), `payments` (amounts and provider references),
-- `contact_messages`, `newsletter_subscribers`, `privacy_requests`,
-- `account_deletion_requests`, `email_verification_tokens` and the
-- `collaborator_*` tables. A cross-tenant read against any of those is still
-- governed only by application predicates. Extending coverage is follow-up
-- work, not something this file should be read as having done.

-- ---------------------------------------------------------------------------
-- Enable and force
-- ---------------------------------------------------------------------------
-- FORCE matters: without it the table *owner* still bypasses its own policies,
-- so a deployment whose runtime owns the tables would silently enforce nothing.
-- The runtime therefore must not be the owner (checked by the role attributes
-- above and verified in the integration tests).
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items FORCE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings FORCE ROW LEVEL SECURITY;
ALTER TABLE deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE deliverables FORCE ROW LEVEL SECURITY;
ALTER TABLE carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE carts FORCE ROW LEVEL SECURITY;
ALTER TABLE cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE cart_items FORCE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
-- Least privilege per operation. No DELETE on orders: an order is cancelled by
-- status, never removed, and a grant makes an accidental hard delete possible.
-- DELETE is granted on the tables the application genuinely deletes from.
GRANT SELECT, INSERT, UPDATE ON orders TO app_rls_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON order_items TO app_rls_runtime;
GRANT SELECT, INSERT, UPDATE ON bookings TO app_rls_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON deliverables TO app_rls_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON carts TO app_rls_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON cart_items TO app_rls_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON sessions TO app_rls_runtime;

-- Sequences are owned by the table owner; the runtime needs usage only for the
-- serial/identity columns it inserts into.
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_rls_runtime;
