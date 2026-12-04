import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { migrationDatabaseUrl } from "./urls";

// Migrations use the direct/unpooled endpoint (ADR-029). A pooled runtime URL
// must never be used for schema changes.
const DATABASE_URL = migrationDatabaseUrl();

export async function runMigrations(): Promise<void> {
  console.log("[db:migrate] connecting to database...");
  const sql = postgres(DATABASE_URL, { max: 1, onnotice: () => {} });

  try {
    console.log("[db:migrate] applying pending drizzle migrations...");
    await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
    console.log("[db:migrate] migrations applied successfully");
  } finally {
    await sql.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMigrations().catch((err) => {
    console.error("[db:migrate] error running migrations:", err);
    process.exit(1);
  });
}
