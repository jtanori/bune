import { isPooledDatabaseUrl } from "./urls";

export interface DatabaseClientOptions {
  max: number;
  idle_timeout: number;
  connect_timeout: number;
  prepare: boolean;
}

/**
 * postgres.js options for the runtime client (ISS-123 §A.2).
 *
 * Neon's pooled endpoint is PgBouncer in transaction mode, which does not
 * support named prepared statements: `prepare` must be false there. On Vercel,
 * keep the per-instance pool small so many serverless instances do not exhaust
 * the database connection limit.
 */
export function resolveDatabaseClientOptions(
  url: string,
  env: Record<string, string | undefined> = process.env,
): DatabaseClientOptions {
  return {
    max: env.VERCEL ? 1 : 5,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: !isPooledDatabaseUrl(url),
  };
}
