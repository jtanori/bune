import { isPooledDatabaseUrl } from "../../src/infrastructure/db/urls";

/** Resolve a direct database URL; refuse a pooled-only fallback before locking. */
export function directDatabaseUrl(env: Record<string, string | undefined> = process.env): string {
  const direct =
    env.DATABASE_URL_UNPOOLED || env.DIRECT_DATABASE_URL || env.POSTGRES_URL_NON_POOLING;
  const fallback = env.DATABASE_URL;
  const url = direct || fallback;
  if (!url) {
    throw new Error(
      "A direct database URL is required (DATABASE_URL_UNPOOLED, DIRECT_DATABASE_URL, or POSTGRES_URL_NON_POOLING)",
    );
  }
  // Validate the selected URL itself: a misconfigured "direct" alias can still
  // point at a pooled endpoint.
  if (isPooledDatabaseUrl(url)) {
    throw new Error(
      "The selected database URL is pooled; set an unpolled DATABASE_URL_UNPOOLED, DIRECT_DATABASE_URL, or POSTGRES_URL_NON_POOLING",
    );
  }
  return url;
}

/** The URL the serving application uses; the fence must reach the same database. */
export function runtimeDatabaseUrl(env: Record<string, string | undefined> = process.env): string {
  const url = env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error("DATABASE_URL is required to bind the rollback fence to the serving database");
  }
  return url;
}

export interface DatabaseIdentity {
  oid: string;
  name: string;
}

export function sameDatabaseIdentity(a: DatabaseIdentity, b: DatabaseIdentity): boolean {
  return a.oid === b.oid && a.name === b.name;
}
