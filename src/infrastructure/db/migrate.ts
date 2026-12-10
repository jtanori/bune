import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { migrationDatabaseUrl, postgresJsConnectionString } from "./urls";
import { inspectFreshDatabase, isFreshEmptyState } from "./fresh-database";

// Migrations use the direct/unpooled endpoint (ADR-029). A pooled runtime URL
// must never be used for schema changes.
const DATABASE_URL = migrationDatabaseUrl();
const MIGRATION_LOCK_NAME = "commerce_schema_migrations";
const CONTRACT_MIGRATION_OPT_IN = "ALLOW_CONTRACT_MIGRATIONS";

/** Only disposable/local targets may run a contract migration without opt-in. */
export function isLocalDatabaseUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^\[(.*)\]$/, "$1").toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

/**
 * Contract migrations must not be applied by the ordinary migration command.
 * They are reserved for the separately approved contract workflow, while local
 * rehearsals may still run them.
 */
export function pendingContractMigrations(root: string = process.cwd(), applied = 0): string[] {
  const drizzleDir = path.join(root, "drizzle");
  const journal = JSON.parse(
    fs.readFileSync(path.join(drizzleDir, "meta", "_journal.json"), "utf8"),
  ) as { entries: { idx: number; tag: string }[] };
  return journal.entries
    .filter((entry) => entry.idx >= applied)
    .filter((entry) => {
      const file = path.join(drizzleDir, `${entry.tag}.sql`);
      if (!fs.existsSync(file)) return false;
      return /--\s*migration-phase:\s*contract\b/i.test(fs.readFileSync(file, "utf8"));
    })
    .map((entry) => entry.tag);
}

/**
 * Contract migrations are a safety boundary for existing databases. A fresh
 * install has no prior data or running code to protect, so the whole chain —
 * including contract entries — is the initial schema.
 */
export function shouldBlockContractMigration(args: {
  pending: readonly string[];
  isLocal: boolean;
  freshEmpty: boolean;
  allowContract: boolean;
}): boolean {
  return args.pending.length > 0 && !args.isLocal && !args.freshEmpty && !args.allowContract;
}

export async function runMigrations(): Promise<void> {
  console.log("[db:migrate] connecting to database...");
  const sql = postgres(postgresJsConnectionString(DATABASE_URL), {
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

    let applied = 0;
    try {
      const rows = await sql<{ count: number }[]>`
        select count(*)::int as count from drizzle.__drizzle_migrations
      `;
      applied = rows[0]?.count ?? 0;
    } catch (error) {
      // A fresh database has no migrations table yet; that is zero applied.
      if ((error as { code?: string } | null)?.code !== "42P01") throw error;
    }
    const contractPending = pendingContractMigrations(process.cwd(), applied);
    const freshEmpty = applied === 0 ? isFreshEmptyState(await inspectFreshDatabase(sql)) : false;
    if (
      shouldBlockContractMigration({
        pending: contractPending,
        isLocal: isLocalDatabaseUrl(DATABASE_URL),
        freshEmpty,
        allowContract: process.env[CONTRACT_MIGRATION_OPT_IN] === "true",
      })
    ) {
      throw new Error(
        `Pending contract migration(s) require the approved contract workflow: ${contractPending.join(", ")}`,
      );
    }
    if (freshEmpty && contractPending.length > 0) {
      console.log(
        "[db:migrate] fresh database: applying contract migrations as part of the initial schema",
      );
    }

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
  runMigrations().catch(() => {
    console.error("[db:migrate] migration failed");
    process.exit(1);
  });
}
