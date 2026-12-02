import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString =
  process.env.DATABASE_URL || "postgres://commerce:commerce@localhost:5433/commerce";

// Singleton connection pool for server environment
const globalForDb = globalThis as unknown as {
  conn: postgres.Sql | undefined;
};

export const sql =
  globalForDb.conn ??
  postgres(connectionString, {
    max: process.env.NODE_ENV === "production" ? 20 : 5,
    idle_timeout: 20,
    connect_timeout: 5,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.conn = sql;
}

export const db = drizzle(sql, { schema });
export type Database = typeof db;
export type DrizzleTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
