import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import {
  finishChecker,
  hasFlag,
  rootFromArgv,
  type AuditCheck,
} from "./release-audit/types";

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
  detail: string
): AuditCheck {
  return { check: id, severity, status, detail };
}

/** Every journal entry has a SQL file + snapshot, and no SQL file is orphaned. */
export function checkJournalConsistency(
  journal: JournalFile,
  sqlFiles: MigrationSqlFile[],
  snapshotFiles: string[]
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
        `${journal.entries.length} journal entries match their SQL + snapshot files`
      )
    : check("migration-journal", "block", "fail", problems.join("; "));
}

/** Destructive DDL/DML needs an explicit `allow-destructive: <reason>` comment. */
export function scanDestructiveOps(files: MigrationSqlFile[]): AuditCheck {
  const violations: string[] = [];
  const destructive = /\b(DROP\s+TABLE|TRUNCATE|DELETE\s+FROM)\b/i;
  const allowComment = /allow-destructive:/i;

  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    lines.forEach((line, index) => {
      if (!destructive.test(line)) return;
      const window = lines.slice(Math.max(0, index - 3), index + 1);
      if (!window.some((candidate) => allowComment.test(candidate))) {
        violations.push(`${file.name}:${index + 1}`);
      }
    });
  }

  return violations.length === 0
    ? check(
        "migration-destructive-ops",
        "block",
        "pass",
        "No unannotated DROP/TRUNCATE/DELETE statements"
      )
    : check(
        "migration-destructive-ops",
        "block",
        "fail",
        `Destructive statements without an allow-destructive comment: ${violations.join(", ")}`
      );
}

/** The database must have applied every journaled migration. */
export function checkAppliedMigrations(
  appliedCount: number,
  journalCount: number
): AuditCheck {
  if (appliedCount < journalCount) {
    return check(
      "migration-applied",
      "block",
      "fail",
      `${journalCount - appliedCount} journaled migration(s) are not applied (${appliedCount}/${journalCount})`
    );
  }
  if (appliedCount > journalCount) {
    return check(
      "migration-applied",
      "warn",
      "warn",
      `Database has ${appliedCount} applied migrations but the journal has ${journalCount}`
    );
  }
  return check(
    "migration-applied",
    "block",
    "pass",
    `All ${journalCount} journaled migrations are applied`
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
  const sql = postgres(databaseUrl, {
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

export async function runMigrationSafety(root: string, options: { noDb?: boolean } = {}) {
  const { journal, sqlFiles, snapshotFiles } = readMigrationFiles(root);
  const checks: AuditCheck[] = [
    checkJournalConsistency(journal, sqlFiles, snapshotFiles),
    scanDestructiveOps(sqlFiles),
  ];

  if (options.noDb) {
    checks.push(
      check(
        "migration-applied",
        "block",
        "skip",
        "Database check skipped (--no-db fixture mode)"
      )
    );
    return checks;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    checks.push(
      check("migration-applied", "block", "fail", "DATABASE_URL is required to verify applied migrations")
    );
    return checks;
  }

  try {
    const applied = await countAppliedMigrations(databaseUrl);
    checks.push(checkAppliedMigrations(applied, journal.entries.length));
  } catch (error) {
    // Raw driver errors can contain connection hosts; keep them out of the
    // uploaded report artifact and log to stderr only.
    console.error("[migration-safety] database check error:", error);
    checks.push(
      check(
        "migration-applied",
        "block",
        "fail",
        "Could not read drizzle.__drizzle_migrations — verify DATABASE_URL is reachable from this runner and the role has SELECT access"
      )
    );
  }

  return checks;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = hasFlag("--root") ? rootFromArgv() : process.cwd();
  runMigrationSafety(root, { noDb: hasFlag("--no-db") })
    .then((checks) => finishChecker("Migration safety", checks))
    .catch((error) => {
      console.error("[migration-safety] unexpected error:", error);
      process.exit(1);
    });
}
