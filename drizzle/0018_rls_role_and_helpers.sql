-- migration-phase: expand
--
-- ISS-156 / DBSEC-05, step 1 of 2: the runtime role and the session-context
-- helper functions used by the row-level security policies.
--
-- This migration has NO behavioral effect on any table. It creates a NOLOGIN
-- role, grants it schema usage, and defines two STABLE functions. No table is
-- touched and no policy exists yet, so no query can read or write differently.
--
-- One operational caveat: the role creation is guarded by IF NOT EXISTS, so a
-- cluster where `app_rls_runtime` already exists keeps its existing attributes.
-- If that role were created as a superuser or with BYPASSRLS by hand, this
-- migration would not fix it and the policies would be inert. The enforcement
-- release must verify the role's attributes on the target (the integration
-- suite asserts them, but that is a different database).
--
-- Step 2 is `docs/migrations/0019_rls_policies.contract.sql`, deliberately a
-- **contract** migration and deliberately NOT in this journal: enabling and
-- forcing RLS on these tables takes the running application down unless it is
-- already connecting as `app_rls_runtime` inside a scoped transaction. A
-- journaled contract migration would also fail every normal release preflight
-- and block ship-able releases, including the one that applies this file. The
-- expand/contract split exists so the role can be provisioned and the
-- application prepared before the enforcing step is published.

-- ---------------------------------------------------------------------------
-- Runtime role
-- ---------------------------------------------------------------------------
-- NOLOGIN: the role exists to carry grants and own policies, not to authenticate.
-- The deployment issues its own LOGIN credential with these attributes; creating
-- a LOGIN role here would bake a password into a tracked migration.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_rls_runtime') THEN
    CREATE ROLE app_rls_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO app_rls_runtime;

-- ---------------------------------------------------------------------------
-- Session context helpers
-- ---------------------------------------------------------------------------
-- A transaction-local setting is absent (NULL) outside a scoped transaction.
-- These helpers normalize NULL and the empty string to NULL, so a policy tested
-- against a missing context yields NULL, which is not TRUE, and the row is
-- filtered. An empty string would otherwise raise a cast error on every query.
-- A malformed value must filter to zero rows, not raise. The naive
-- `NULLIF(...)::uuid` throws `invalid input syntax for type uuid` for anything
-- that is not a UUID, which turns one bad context into a 500 on every query
-- instead of an empty result — the opposite of failing closed. Verified: the
-- regex form returns NULL for both '' and 'not-a-uuid'.
CREATE OR REPLACE FUNCTION public.app_current_user_id() RETURNS uuid
LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE
    WHEN current_setting('app.user_id', true) ~
      '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    THEN current_setting('app.user_id', true)::uuid
    ELSE NULL
  END
$$;

-- Guest carts are addressed by an opaque session id the browser proves it holds.
-- It is deliberately separate from app.user_id: a guest cart must be reachable
-- without a user row, and a signed-in cart must not be reachable by guessing a
-- guest session id.
CREATE OR REPLACE FUNCTION public.app_current_guest_session() RETURNS text
LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $$
  SELECT NULLIF(current_setting('app.guest_session_id', true), '')
$$;
