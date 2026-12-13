/**
 * Database URL resolution (ISS-123, ADR-003, ADR-029).
 *
 * Neon exposes two endpoints:
 *  - pooled (`-pooler`, PgBouncer transaction mode) for application traffic;
 *  - direct (no `-pooler`) for migrations, `pg_dump`, and session-level work.
 *
 * Keep this module free of Next.js imports: `drizzle.config.ts` and the
 * release-audit scripts load it outside the app runtime.
 */

export const LOCAL_DATABASE_URL = "postgres://commerce:commerce@localhost:5434/commerce_bune";

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function envValue(
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  key: string,
): string | undefined {
  return nonEmpty(env[key]);
}

/**
 * Runtime URL: `DATABASE_URL` → `POSTGRES_URL` → local compose default.
 * On Vercel + Neon this is normally the pooled `DATABASE_URL`.
 */
export function runtimeDatabaseUrl(
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): string {
  return envValue(env, "DATABASE_URL") ?? envValue(env, "POSTGRES_URL") ?? LOCAL_DATABASE_URL;
}

/**
 * Migration/admin URL: `DATABASE_URL_UNPOOLED` → `DIRECT_DATABASE_URL` →
 * `POSTGRES_URL_NON_POOLING` → `DATABASE_URL` → local compose default.
 */
export function migrationDatabaseUrl(
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): string {
  return (
    envValue(env, "DATABASE_URL_UNPOOLED") ??
    envValue(env, "DIRECT_DATABASE_URL") ??
    envValue(env, "POSTGRES_URL_NON_POOLING") ??
    envValue(env, "DATABASE_URL") ??
    LOCAL_DATABASE_URL
  );
}

/**
 * True when a migration/administration URL is explicitly configured. Used by
 * the release audit to fail loudly instead of silently targeting localhost.
 */
export function hasExplicitMigrationDatabaseUrl(
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(
    envValue(env, "DATABASE_URL_UNPOOLED") ??
    envValue(env, "DIRECT_DATABASE_URL") ??
    envValue(env, "POSTGRES_URL_NON_POOLING") ??
    envValue(env, "DATABASE_URL"),
  );
}

/**
 * True for a Neon/PgBouncer pooled endpoint: a `-pooler` hostname, port 6432,
 * or `pgbouncer=true`. Pure string/URL parsing — no network access.
 */
export function isPooledDatabaseUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase().includes("-pooler")) return true;
    if (parsed.port === "6432") return true;
    if (parsed.searchParams.get("pgbouncer")?.toLowerCase() === "true") return true;
    return false;
  } catch {
    // Non-standard connection strings still get a conservative string check.
    return /-pooler|[:@]6432(?:[/?]|$)|[?&]pgbouncer=true/i.test(trimmed);
  }
}

/** Diagnostics only; behavior must never depend on the provider name. */
export function isNeonDatabaseUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;

  try {
    return new URL(trimmed).hostname.toLowerCase().includes("neon.tech");
  } catch {
    return /neon\.tech/i.test(trimmed);
  }
}

/** Password-free host + database label for diagnostics and logs. */
export function describeDatabaseUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "unset";

  try {
    const parsed = new URL(trimmed);
    const database = parsed.pathname.replace(/^\//, "") || "unknown";
    return `${parsed.hostname}/${database}`;
  } catch {
    return "unparseable";
  }
}

/**
 * Remove libpq-only query parameters that postgres.js does not consume.
 *
 * `sslrootcert` is meaningful to libpq/`pg_dump`, but postgres.js leaves it in
 * the query object and forwards it as a server startup parameter, which
 * PostgreSQL rejects. `sslmode=verify-full` is what actually enables verified
 * TLS in postgres.js; custom CA files belong to the libpq tools. The rest of
 * the query is preserved verbatim (no form re-encoding).
 */
export function postgresJsConnectionString(url: string): string {
  return url.replace(/([?&])sslrootcert=[^&]*(&|$)/, (_match, prefix: string, trailing: string) => {
    if (trailing === "&") return prefix === "?" ? "?" : "&";
    return "";
  });
}
