# Database role and transport inventory

This is a read-only evidence procedure, not a grant or RLS deployment. Run it
only with owner authorization against a verified production-equivalent target;
first confirm the database and principal by a trusted out-of-band method. Do not
paste connection strings, secrets, customer data or raw output into public
issues. The inventory account may lack visibility into some metadata; missing
rows do not prove missing privileges. Compare against the provider's control
plane and repeat after role or schema changes.

Use a trusted SQL client, record its version and collect these results into a
restricted evidence store. Record pseudonyms and effective privilege facts in
release evidence. Queries inspect metadata and current connection state only:

```sql
SELECT current_database(), current_user, session_user;
SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb,
       rolcanlogin, rolreplication, rolbypassrls
FROM pg_catalog.pg_roles ORDER BY rolname;
SELECT member.rolname AS member, parent.rolname AS granted_role,
       membership.admin_option
FROM pg_catalog.pg_auth_members membership
JOIN pg_catalog.pg_roles member ON member.oid = membership.member
JOIN pg_catalog.pg_roles parent ON parent.oid = membership.roleid
ORDER BY 1, 2;
SELECT n.nspname, c.relname, pg_catalog.pg_get_userbyid(c.relowner) AS owner,
       c.relrowsecurity, c.relforcerowsecurity
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
ORDER BY 1, 2;
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_catalog.pg_policies WHERE schemaname = 'public' ORDER BY 1, 2, 3;
SELECT table_schema, table_name, grantee, privilege_type, is_grantable
FROM information_schema.role_table_grants
WHERE table_schema = 'public' ORDER BY 1, 2, 3, 4;
SELECT ssl, version, cipher FROM pg_catalog.pg_stat_ssl
WHERE pid = pg_backend_pid();
```

Repeat privilege checks for the actual runtime, worker, migration, backup and
administrative identities. Inspect effective grants, inherited memberships,
PUBLIC/default privileges, schema/sequence/function privileges, ownership,
role-switch paths and security-definer functions; `role_table_grants` alone is
not an exhaustive effective-grants proof. Verify runtime cannot perform DDL,
assume an elevated role, bypass RLS or mutate protected audit records. Verify
required operations still work for workers, guest checkout, authentication and
administrators before tightening any grants.

`pg_stat_ssl` shows encryption on the observed backend connection only; it does
not establish that the client verified the server certificate or that a pooled
frontend connection has equivalent properties. Validate supported TLS and
certificate-verification settings separately at both endpoints with the actual
provider and client. The existence of separate URLs does not prove separate
principals. Record owner, evidence source, limitations, exceptions and expiry in
the release gate. No RLS enforcement should be enabled until the staged role,
transaction context and old-version compatibility decisions in the remediation
plan are independently tested and approved.

## Automated partial check

`DB_SECURITY_INVENTORY_URL` must be an explicitly authorized runtime connection
for the verified target; run `npx tsx scripts/security/database-runtime-check.ts`.
It does not log the URL or identity. Exit 1 means a connection error or a failed
partial check. Exit 2 means the partial checks passed but the audit remains
incomplete; no exit code certifies TLS identity verification or policy
correctness. It checks the current role's elevated memberships, ownership and
RLS flags for seven named tables, effective mutation privileges on the audit
table, and backend SSL state. A passing flag does not prove correct policies,
complete least privilege, frontend pooler TLS, or application compatibility.
This command is not connected to the release gate and makes no changes.
