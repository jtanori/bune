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
const EXPAND_ONLY_OPT_IN = "MIGRATE_EXPAND_ONLY";

/** Only disposable/local targets may run a contract migration without opt-in. */
export function isLocalDatabaseUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^\[(.*)\]$/, "$1").toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

interface Journal {
  version?: string;
  dialect?: string;
  entries: { idx: number; tag: string; [key: string]: unknown }[];
}

function readJournal(root: string): Journal {
  return JSON.parse(
    fs.readFileSync(path.join(root, "drizzle", "meta", "_journal.json"), "utf8"),
  ) as Journal;
}

function isContractEntry(entry: { tag: string }, root: string): boolean {
  const file = path.join(root, "drizzle", `${entry.tag}.sql`);
  if (!fs.existsSync(file)) return false;
  return /--\s*migration-phase:\s*contract\b/i.test(fs.readFileSync(file, "utf8"));
}

/**
 * Apply pending expand migrations but stop before the first pending contract.
 * Expands that sit after a contract cannot be applied without crossing it, so
 * that layout is rejected rather than silently reordered.
 */
export function selectExpandOnlyEntries(
  journal: Journal,
  root: string,
  applied: number,
): { entries: Journal["entries"]; deferred: string[] } {
  const pending = journal.entries.filter((entry) => entry.idx >= applied);
  const firstContract = pending.findIndex((entry) => isContractEntry(entry, root));
  if (firstContract === -1) return { entries: journal.entries, deferred: [] };

  const firstContractIdx = pending[firstContract]!.idx;
  const late = pending.slice(firstContract + 1).filter((entry) => !isContractEntry(entry, root));
  if (late.length > 0) {
    throw new Error(
      `expand-only migration cannot cross contract ${pending[firstContract]!.tag}; ` +
        `later expand(s) would be skipped: ${late.map((entry) => entry.tag).join(", ")}`,
    );
  }

  return {
    entries: journal.entries.filter((entry) => entry.idx < firstContractIdx),
    deferred: pending.slice(firstContract).map((entry) => entry.tag),
  };
}

export function shouldRefuseExpandOnly(args: {
  expandOnly: boolean;
  applied: number;
  freshEmpty: boolean;
}): boolean {
  return args.expandOnly && args.applied === 0 && !args.freshEmpty;
}

/** Write a temporary migrations folder containing only the selected entries. */
function writeMigrationSubset(root: string, journal: Journal, entries: Journal["entries"]): string {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "drizzle-expand-only-"));
  fs.mkdirSync(path.join(dir, "meta"), { recursive: true });
  for (const entry of entries) {
    fs.copyFileSync(
      path.join(root, "drizzle", `${entry.tag}.sql`),
      path.join(dir, `${entry.tag}.sql`),
    );
  }
  fs.writeFileSync(
    path.join(dir, "meta", "_journal.json"),
    `${JSON.stringify({ ...journal, entries }, null, 2)}\n`,
  );
  return dir;
}

export function pendingContractMigrations(root: string = process.cwd(), applied = 0): string[] {
  return readJournal(root)
    .entries.filter((entry) => entry.idx >= applied)
    .filter((entry) => isContractEntry(entry, root))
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
    const allowContract = process.env[CONTRACT_MIGRATION_OPT_IN] === "true";
    const expandOnly = process.env[EXPAND_ONLY_OPT_IN] === "true";

    if (expandOnly && allowContract) {
      throw new Error(`${EXPAND_ONLY_OPT_IN} cannot be combined with ${CONTRACT_MIGRATION_OPT_IN}`);
    }
    if (
      shouldRefuseExpandOnly({
        expandOnly,
        applied,
        freshEmpty,
      })
    ) {
      // Preflight rejects this state, but a direct invocation must fail closed:
      // an existing database with no recorded migrations is ambiguous, and the
      // full chain would apply the contract without approval.
      throw new Error(
        "expand-only requires an existing database with applied migrations; refusing an ambiguous empty journal",
      );
    }

    if (!expandOnly) {
      if (
        shouldBlockContractMigration({
          pending: contractPending,
          isLocal: isLocalDatabaseUrl(DATABASE_URL),
          freshEmpty,
          allowContract,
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
    }

    if (expandOnly && applied > 0 && contractPending.length > 0) {
      // Application-first release: apply only what can precede the contract,
      // then let the protected contract workflow cross it.
      const journal = readJournal(process.cwd());
      const selection = selectExpandOnlyEntries(journal, process.cwd(), applied);
      const folder = writeMigrationSubset(process.cwd(), journal, selection.entries);
      try {
        console.log(
          `[db:migrate] expand-only: applying ${selection.entries.length - applied} pending expand migration(s); deferring ${selection.deferred.join(", ")}`,
        );
        await migrate(drizzle(sql), { migrationsFolder: folder });
      } finally {
        fs.rmSync(folder, { recursive: true, force: true });
      }
      console.log("[db:migrate] expand migrations applied successfully; contract deferred");
      return;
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
