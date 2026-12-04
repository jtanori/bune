#!/usr/bin/env npx tsx
/**
 * Migration phase plan (ISS-128 §C).
 *
 * Reads the Drizzle journal + SQL files and classifies pending migrations as
 * expand or contract. `missingPhase` blocks CI and the release preflight; a
 * pending contract entry blocks the code release and points at the separate
 * contract workflow.
 *
 *   npx tsx scripts/migrations/plan.ts --json
 *   npx tsx scripts/migrations/plan.ts --json --applied 7
 */
import fs from "node:fs";
import path from "node:path";
import { LEGACY_MIGRATIONS, parseMigrationPhase } from "../check-migration-safety";

export interface MigrationPlanEntry {
  idx: number;
  tag: string;
}

export interface MigrationPlanJournal {
  entries: MigrationPlanEntry[];
}

export interface MigrationPlanSqlFile {
  name: string;
  content: string;
}

export interface MigrationPlan {
  applied: number;
  journalCount: number;
  pending: string[];
  expand: string[];
  contract: string[];
  missingPhase: string[];
}

function tagOf(fileName: string): string {
  return fileName.replace(/\.sql$/, "");
}

/**
 * Pure planner. `applied` is the count from drizzle.__drizzle_migrations.
 * Legacy migrations are grandfathered as expand-phase when still pending.
 */
export function buildMigrationPlan(
  journal: MigrationPlanJournal,
  sqlFiles: MigrationPlanSqlFile[],
  applied: number,
  legacy: ReadonlySet<string> = LEGACY_MIGRATIONS,
): MigrationPlan {
  const byTag = new Map(sqlFiles.map((file) => [tagOf(file.name), file]));
  const missingPhase = sqlFiles
    .map((file) => tagOf(file.name))
    .filter((tag) => !legacy.has(tag) && parseMigrationPhase(byTag.get(tag)!.content) === null)
    .sort();

  const pendingEntries = journal.entries.filter((entry) => entry.idx >= applied);
  const expand: string[] = [];
  const contract: string[] = [];

  for (const entry of pendingEntries) {
    const file = byTag.get(entry.tag);
    if (!file) continue;

    const phase = parseMigrationPhase(file.content);
    if (phase === "contract") {
      contract.push(entry.tag);
    } else if (phase === "expand" || legacy.has(entry.tag)) {
      expand.push(entry.tag);
    }
  }

  return {
    applied,
    journalCount: journal.entries.length,
    pending: pendingEntries.map((entry) => entry.tag),
    expand,
    contract,
    missingPhase,
  };
}

export function readMigrationPlan(root: string, applied: number): MigrationPlan {
  const drizzleDir = path.join(root, "drizzle");
  const journal = JSON.parse(
    fs.readFileSync(path.join(drizzleDir, "meta", "_journal.json"), "utf8"),
  ) as MigrationPlanJournal;
  const sqlFiles = fs
    .readdirSync(drizzleDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({
      name,
      content: fs.readFileSync(path.join(drizzleDir, name), "utf8"),
    }));

  return buildMigrationPlan(journal, sqlFiles, applied);
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const applied = Number(argValue("--applied") ?? "0");
  if (!Number.isInteger(applied) || applied < 0) {
    console.error("[migrations:plan] --applied must be a non-negative integer");
    process.exit(1);
  }

  const plan = readMigrationPlan(argValue("--root") ?? process.cwd(), applied);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(plan, null, 2));
  } else {
    console.log(`Applied: ${plan.applied}/${plan.journalCount}`);
    console.log(`Pending expand: ${plan.expand.join(", ") || "(none)"}`);
    console.log(`Pending contract: ${plan.contract.join(", ") || "(none)"}`);
    console.log(`Missing phase: ${plan.missingPhase.join(", ") || "(none)"}`);
  }

  if (plan.missingPhase.length > 0) {
    process.exit(1);
  }
}
