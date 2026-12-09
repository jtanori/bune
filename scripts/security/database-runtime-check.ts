#!/usr/bin/env npx tsx
/** Read-only, partial runtime-role checks. Never treat this as a complete audit. */
import postgres from "postgres";
import { postgresJsConnectionString } from "../../src/infrastructure/db/urls";

const TABLES = [
  "orders",
  "order_items",
  "bookings",
  "deliverables",
  "carts",
  "cart_items",
  "sessions",
] as const;

export async function inspectRuntimeDatabase(client: postgres.Sql) {
  const [role] = await client<
    { superuser: boolean; bypass_rls: boolean; elevated_membership: boolean }[]
  >`
    SELECT r.rolsuper AS superuser, r.rolbypassrls AS bypass_rls,
      EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles candidate
        WHERE (candidate.rolsuper OR candidate.rolbypassrls OR candidate.rolcreaterole)
          AND pg_catalog.pg_has_role(current_user, candidate.oid, 'MEMBER')
      ) AS elevated_membership
    FROM pg_catalog.pg_roles r WHERE r.rolname = current_user
  `;
  if (!role) throw new Error("Role inventory unavailable");
  const relations = await client<
    { name: string; rls: boolean; forced: boolean; owner_or_member: boolean }[]
  >`
    SELECT c.relname AS name, c.relrowsecurity AS rls, c.relforcerowsecurity AS forced,
      pg_catalog.pg_has_role(current_user, c.relowner, 'MEMBER') AS owner_or_member
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relname = ANY(${client.array([...TABLES])})
  `;
  const [audit] = await client<
    {
      exists: boolean;
      can_update: boolean;
      can_delete: boolean;
      can_truncate: boolean;
      owner_or_member: boolean;
    }[]
  >`
    SELECT c.oid IS NOT NULL AS exists,
      COALESCE(pg_catalog.has_table_privilege(current_user, c.oid, 'UPDATE'), false) AS can_update,
      COALESCE(pg_catalog.has_table_privilege(current_user, c.oid, 'DELETE'), false) AS can_delete,
      COALESCE(pg_catalog.has_table_privilege(current_user, c.oid, 'TRUNCATE'), false) AS can_truncate,
      COALESCE(pg_catalog.pg_has_role(current_user, c.relowner, 'MEMBER'), false) AS owner_or_member
    FROM (SELECT pg_catalog.to_regclass('public.admin_audit_log') AS oid) target
    LEFT JOIN pg_catalog.pg_class c ON c.oid = target.oid
  `;
  const [tls] = await client<
    { ssl: boolean }[]
  >`SELECT ssl FROM pg_catalog.pg_stat_ssl WHERE pid = pg_catalog.pg_backend_pid()`;
  return {
    role,
    tables: TABLES.map(
      (name) =>
        relations.find((row) => row.name === name) ?? {
          name,
          rls: false,
          forced: false,
          owner_or_member: false,
          missing: true,
        },
    ),
    audit,
    backendTls: tls?.ssl ?? false,
    // Backend encryption does not prove client certificate verification or the
    // pooler's frontend transport. No automated result can establish this.
    certificateVerification: "not verified",
  };
}

async function main() {
  const url = process.env.DB_SECURITY_INVENTORY_URL;
  if (!url) throw new Error("DB_SECURITY_INVENTORY_URL is required");
  const client = postgres(postgresJsConnectionString(url), {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });
  try {
    const result = await inspectRuntimeDatabase(client);
    console.log(JSON.stringify(result, null, 2));
    if (
      result.role.superuser ||
      result.role.bypass_rls ||
      result.role.elevated_membership ||
      result.tables.some((t) => !t.rls || !t.forced || t.owner_or_member || "missing" in t) ||
      !result.audit?.exists ||
      result.audit.can_update ||
      result.audit.can_delete ||
      result.audit.can_truncate ||
      result.audit.owner_or_member ||
      !result.backendTls
    ) {
      process.exitCode = 1;
    } else {
      // Partial metadata checks cannot establish certificate verification,
      // policy correctness, privileges outside these tables, or pooler behavior.
      process.exitCode = 2;
    }
  } finally {
    await client.end({ timeout: 2 });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(() => {
    console.error("[database-runtime-check] inventory failed");
    process.exitCode = 1;
  });
}
