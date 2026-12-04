import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { migrationDatabaseUrl } from "./urls";

// Migrations use the direct/unpooled endpoint (ADR-029). A pooled runtime URL
// must never be used for schema changes.
const DATABASE_URL = migrationDatabaseUrl();
const MIGRATION_LOCK_NAME = "commerce_schema_migrations";

export async function runMigrations(): Promise<void> {
  console.log("[db:migrate] connecting to database...");
  const sql = postgres(DATABASE_URL, {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });

  let locked = false;
  try {
    // Session-level advisory lock: two release runners cannot migrate the same
    // database concurrently. The timeouts fail fast instead of hanging.
    await sql`set lock_timeout = '15s'`;
    await sql`set statement_timeout = '10min'`;
    await sql`select pg_advisory_lock(hashtext(${MIGRATION_LOCK_NAME})::bigint)`;
    locked = true;
    console.log("[db:migrate] advisory lock acquired");

    console.log("[db:migrate] applying pending drizzle migrations...");
    await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
    console.log("[db:migrate] migrations applied successfully");
  } finally {
    if (locked) {
      await sql`select pg_advisory_unlock(hashtext(${MIGRATION_LOCK_NAME})::bigint)`.catch(() => {
        // The connection may already be gone; the lock is released on close.
      });
    }
    await sql.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMigrations().catch((err) => {
    console.error("[db:migrate] error running migrations:", err);
    process.exit(1);
  });
}
