import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import {
  describeDatabaseUrl,
  hasExplicitMigrationDatabaseUrl,
  isPooledDatabaseUrl,
  migrationDatabaseUrl,
  postgresJsConnectionString,
} from "../src/infrastructure/db/urls";
import { finishChecker, hasFlag, rootFromArgv, type AuditCheck } from "./release-audit/types";

export interface JournalEntry {
  idx: number;
  tag: string;
  when?: number;
}

export interface JournalFile {
  version?: number;
  entries: JournalEntry[];
}

export interface MigrationSqlFile {
  name: string;
  content: string;
}

function check(
  id: string,
  severity: AuditCheck["severity"],
  status: AuditCheck["status"],
  detail: string,
): AuditCheck {
  return { check: id, severity, status, detail };
}

/** Every journal entry has a SQL file + snapshot, and no SQL file is orphaned. */
export function checkJournalConsistency(
  journal: JournalFile,
  sqlFiles: MigrationSqlFile[],
  snapshotFiles: string[],
): AuditCheck {
  const problems: string[] = [];
  const fileNames = new Set(sqlFiles.map((file) => file.name.replace(/\.sql$/, "")));
  const tags = new Set<string>();

  for (const entry of journal.entries) {
    if (tags.has(entry.tag)) problems.push(`duplicate journal tag ${entry.tag}`);
    tags.add(entry.tag);
    if (!fileNames.has(entry.tag)) {
      problems.push(`journal entry ${entry.tag} has no drizzle/${entry.tag}.sql`);
    }
    const snapshot = `meta/${String(entry.idx).padStart(4, "0")}_snapshot.json`;
    if (!snapshotFiles.includes(snapshot)) {
      problems.push(`journal entry ${entry.tag} has no drizzle/${snapshot}`);
    }
  }

  for (const file of sqlFiles) {
    const tag = file.name.replace(/\.sql$/, "");
    if (!tags.has(tag)) {
      problems.push(`drizzle/${file.name} is not in the journal (unapplied/orphaned)`);
    }
  }

  return problems.length === 0
    ? check(
        "migration-journal",
        "block",
        "pass",
        `${journal.entries.length} journal entries match their SQL + snapshot files`,
      )
    : check("migration-journal", "block", "fail", problems.join("; "));
}

export type MigrationPhase = "expand" | "contract" | null;

/**
 * Migrations generated before the phase rule was introduced (ISS-123 §C).
 * This list is frozen: every migration added later must carry a phase marker.
 */
export const LEGACY_MIGRATIONS = new Set([
  "0000_nervous_sally_floyd",
  "0001_tearful_hellcat",
  "0002_lush_scrambler",
  "0003_minor_micromax",
  "0004_legal_alex_power",
  "0005_stormy_loa",
]);

export function parseMigrationPhase(content: string): MigrationPhase {
  const match = content.match(/--\s*migration-phase:\s*(expand|contract)\b/i);
  return match ? (match[1]!.toLowerCase() as "expand" | "contract") : null;
}

/** Requires a reason after the colon: `-- allow-destructive: <reason>`. */
export function hasAllowDestructive(content: string): boolean {
  return /--\s*allow-destructive:\s*\S+/i.test(content);
}

/** Ignore destructive words that only appear in comments. */
function stripSqlComments(content: string): string {
  return content.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
}

/**
 * Destructive/blocking operations in one migration file. Statements are split
 * on Drizzle's `--> statement-breakpoint` so an `ALTER TABLE` is paired with
 * the clause that follows it, not with an unrelated later statement.
 */
export function findDestructiveOps(content: string): string[] {
  // Split before stripping comments: the `--> statement-breakpoint` marker
  // itself starts with `--`.
  const statements = content
    .split(/-->\s*statement-breakpoint/i)
    .map((statement) => stripSqlComments(statement));
  const found = new Set<string>();

  for (const statement of statements) {
    if (/\bDROP\s+TABLE\b/i.test(statement)) found.add("DROP TABLE");
    // A standalone trigger declaration registers a guard; it does not truncate.
    // Match the complete, narrow syntax so trailing SQL still gets scanned.
    const truncateGuard =
      /^\s*CREATE\s+TRIGGER\s+(?:"[^"]+"|\w+)\s+BEFORE\s+TRUNCATE\s+ON\s+(?:"[^"]+"|\w+)\s+FOR\s+EACH\s+STATEMENT\s+EXECUTE\s+FUNCTION\s+(?:"[^"]+"|\w+)\s*\(\s*\)\s*;\s*$/i.test(
        statement,
      );
    if (/\bTRUNCATE\b/i.test(statement) && !truncateGuard) found.add("TRUNCATE");
    if (/\bDELETE\s+FROM\b/i.test(statement)) found.add("DELETE FROM");

    if (/\bALTER\s+TABLE\b/i.test(statement)) {
      if (/\bDROP\s+COLUMN\b/i.test(statement)) found.add("DROP COLUMN");
      if (/\bRENAME\s+COLUMN\b/i.test(statement)) found.add("RENAME COLUMN");
      if (/\bALTER\s+COLUMN\b/i.test(statement) && /\bTYPE\b/i.test(statement)) {
        found.add("ALTER COLUMN TYPE");
      }
      if (/\bSET\s+NOT\s+NULL\b/i.test(statement)) found.add("SET NOT NULL");
      if (/\bDROP\s+CONSTRAINT\b/i.test(statement)) found.add("DROP CONSTRAINT");
    }
  }

  return [...found];
}

/**
 * Every non-legacy migration carries `-- migration-phase: expand|contract`.
 * Destructive/blocking operations additionally require the contract phase and
 * an `-- allow-destructive: <reason>` annotation.
 */
export function scanDestructiveOps(files: MigrationSqlFile[]): AuditCheck {
  const violations: string[] = [];

  for (const file of files) {
    const ops = findDestructiveOps(file.content);
    if (ops.length === 0) continue;

    const phase = parseMigrationPhase(file.content);
    const annotated = hasAllowDestructive(file.content);

    if (phase !== "contract") {
      violations.push(`${file.name} (${ops.join(", ")}): requires -- migration-phase: contract`);
      continue;
    }
    if (!annotated) {
      violations.push(`${file.name} (${ops.join(", ")}): requires -- allow-destructive: <reason>`);
    }
  }

  return violations.length === 0
    ? check(
        "migration-destructive-ops",
        "block",
        "pass",
        "No unphased destructive/blocking statements",
      )
    : check(
        "migration-destructive-ops",
        "block",
        "fail",
        `Destructive/blocking statements without contract phase + allow-destructive: ${violations.join("; ")}`,
      );
}

/** New migrations must declare whether they are expand or contract. */
export function checkMigrationPhases(files: MigrationSqlFile[]): AuditCheck {
  const missing = files
    .filter((file) => !LEGACY_MIGRATIONS.has(file.name.replace(/\.sql$/, "")))
    .filter((file) => parseMigrationPhase(file.content) === null)
    .map((file) => file.name);

  return missing.length === 0
    ? check(
        "migration-phase",
        "block",
        "pass",
        "Every non-legacy migration declares expand or contract",
      )
    : check(
        "migration-phase",
        "block",
        "fail",
        `Migrations missing -- migration-phase: expand|contract: ${missing.join(", ")}`,
      );
}

/** The database must have applied every journaled migration. */
export function checkAppliedMigrations(
  appliedCount: number,
  journalCount: number,
  deferredContracts = 0,
): AuditCheck {
  const expected = journalCount - deferredContracts;
  if (deferredContracts > 0) {
    // Application-first release: every expand must be applied and every
    // contract must still be pending. Either direction is a failed assumption.
    return appliedCount === expected
      ? check(
          "migration-applied",
          "block",
          "pass",
          `${expected}/${journalCount} applied; ${deferredContracts} contract migration(s) deliberately deferred`,
        )
      : check(
          "migration-applied",
          "block",
          "fail",
          `expected ${expected} applied migrations with ${deferredContracts} contract(s) deferred, found ${appliedCount}`,
        );
  }
  if (appliedCount < journalCount) {
    return check(
      "migration-applied",
      "block",
      "fail",
      `${journalCount - appliedCount} journaled migration(s) are not applied (${appliedCount}/${journalCount})`,
    );
  }
  if (appliedCount > journalCount) {
    return check(
      "migration-applied",
      "warn",
      "warn",
      `Database has ${appliedCount} applied migrations but the journal has ${journalCount}`,
    );
  }
  return check(
    "migration-applied",
    "block",
    "pass",
    `All ${journalCount} journaled migrations are applied`,
  );
}

function readJsonFile<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
}

function readMigrationFiles(root: string): {
  journal: JournalFile;
  sqlFiles: MigrationSqlFile[];
  snapshotFiles: string[];
} {
  const drizzleDir = path.join(root, "drizzle");
  const journal = readJsonFile<JournalFile>(path.join(drizzleDir, "meta", "_journal.json"));
  const sqlFiles = fs
    .readdirSync(drizzleDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({
      name,
      content: fs.readFileSync(path.join(drizzleDir, name), "utf8"),
    }));
  const metaDir = path.join(drizzleDir, "meta");
  const snapshotFiles = fs.existsSync(metaDir)
    ? fs
        .readdirSync(metaDir)
        .filter((name) => name.endsWith("_snapshot.json"))
        .map((name) => `meta/${name}`)
    : [];

  return { journal, sqlFiles, snapshotFiles };
}

async function countAppliedMigrations(databaseUrl: string): Promise<number> {
  const sql = postgres(postgresJsConnectionString(databaseUrl), {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });
  try {
    const rows = await sql<{ count: number }[]>`
      select count(*)::int as count from drizzle.__drizzle_migrations
    `;
    return rows[0]?.count ?? 0;
  } finally {
    await sql.end();
  }
}

export async function runMigrationSafety(
  root: string,
  options: { noDb?: boolean; deferContract?: boolean } = {},
) {
  const { journal, sqlFiles, snapshotFiles } = readMigrationFiles(root);
  const phases = new Map(
    sqlFiles.map((file) => [file.name.replace(/\.sql$/, ""), parseMigrationPhase(file.content)]),
  );
  const checks: AuditCheck[] = [
    checkJournalConsistency(journal, sqlFiles, snapshotFiles),
    checkMigrationPhases(sqlFiles),
    scanDestructiveOps(sqlFiles),
  ];

  const explicitUrl = hasExplicitMigrationDatabaseUrl();

  if (explicitUrl) {
    const resolved = migrationDatabaseUrl();
    checks.push(
      isPooledDatabaseUrl(resolved)
        ? check(
            "migration-url",
            "warn",
            "warn",
            `Migration URL resolves to a pooled endpoint (${describeDatabaseUrl(resolved)}); set DATABASE_URL_UNPOOLED to the direct Neon URL`,
          )
        : check(
            "migration-url",
            "warn",
            "pass",
            `Migration URL uses a direct endpoint (${describeDatabaseUrl(resolved)})`,
          ),
    );
  }

  if (options.noDb) {
    checks.push(
      check("migration-applied", "block", "skip", "Database check skipped (--no-db fixture mode)"),
    );
    return checks;
  }

  if (!explicitUrl) {
    checks.push(
      check(
        "migration-applied",
        "block",
        "fail",
        "DATABASE_URL_UNPOOLED (or DATABASE_URL) is required to verify applied migrations",
      ),
    );
    return checks;
  }

  const databaseUrl = migrationDatabaseUrl();

  try {
    const applied = await countAppliedMigrations(databaseUrl);
    if (options.deferContract) {
      // The deferral is a property of the journal, not of the observed count:
      // the last entry must still be the deferred contract, and exactly that
      // one entry must remain unapplied. Deriving it from `applied` would
      // report success when the contract was already applied.
      const last = journal.entries[journal.entries.length - 1];
      const lastPhase = last ? phases.get(last.tag) : undefined;
      if (lastPhase !== "contract") {
        checks.push(
          check(
            "migration-applied",
            "block",
            "fail",
            "defer-contract requires the last journal entry to be a contract migration",
          ),
        );
      } else {
        checks.push(checkAppliedMigrations(applied, journal.entries.length, 1));
      }
    } else {
      checks.push(checkAppliedMigrations(applied, journal.entries.length));
    }
  } catch (error) {
    // Raw driver errors can contain connection hosts; keep them out of the
    // uploaded report artifact and log to stderr only.
    console.error("[migration-safety] database check error:", error);
    checks.push(
      check(
        "migration-applied",
        "block",
        "fail",
        "Could not read drizzle.__drizzle_migrations — verify DATABASE_URL_UNPOOLED (or DATABASE_URL) is reachable from this runner and the role has SELECT access",
      ),
    );
  }

  return checks;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = hasFlag("--root") ? rootFromArgv() : process.cwd();
  runMigrationSafety(root, {
    noDb: hasFlag("--no-db"),
    deferContract: hasFlag("--defer-contract"),
  })
    .then((checks) => finishChecker("Migration safety", checks))
    .catch((error) => {
      console.error("[migration-safety] unexpected error:", error);
      process.exit(1);
    });
}
