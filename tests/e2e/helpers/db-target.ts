import { isLocalDatabaseUrl } from "@/infrastructure/db/production-guard";

/**
 * The database an E2E spec is about to write fixtures into.
 *
 * Gate 4 and Gate 6 share one database, and the specs that seed rows assume it
 * is the disposable local one. `DATABASE_URL` is the same variable CI and
 * `.env.local` point at production-classified endpoints, so a run with the
 * wrong environment exported would delete and insert real catalog rows.
 *
 * `isProductionClassified()` is the wrong predicate here: it treats
 * `NODE_ENV=production` as production, and the E2E suite legitimately runs
 * against a production *build* (`next start`) of a local database. Seed safety
 * is about the target, so the target is what gets classified.
 */
export function assertLocalTestDatabase(spec: string): string {
  const url = process.env.DATABASE_URL ?? "postgres://commerce:commerce@localhost:5433/commerce";
  if (!isLocalDatabaseUrl(url)) {
    throw new Error(
      `${spec}: refusing to seed fixtures into a non-local database (${redact(url)}). ` +
        "Point DATABASE_URL at the disposable local test database.",
    );
  }
  return url;
}

/** Keeps credentials out of test output while still naming the endpoint. */
function redact(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.hostname}:${parsed.port}${parsed.pathname}`;
  } catch {
    return "<unparseable DATABASE_URL>";
  }
}
