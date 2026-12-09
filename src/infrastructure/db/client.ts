import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { resolveDatabaseClientOptions } from "./client-options";
import * as schema from "./schema";
import { postgresJsConnectionString, runtimeDatabaseUrl } from "./urls";

const connectionString = runtimeDatabaseUrl();

// Cache the client globally in every environment so warm serverless instances
// reuse the pool instead of opening a new one per request (ISS-123 §A.2).
const globalForDb = globalThis as unknown as {
  conn: postgres.Sql | undefined;
};

export const sql =
  globalForDb.conn ??
  postgres(
    postgresJsConnectionString(connectionString),
    resolveDatabaseClientOptions(connectionString),
  );

globalForDb.conn = sql;

export const db = drizzle(sql, { schema });
export type Database = typeof db;
export type DrizzleTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
