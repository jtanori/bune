#!/usr/bin/env npx tsx
/**
 * Retention dry-run / enforcement CLI (ISS-163 / ADR-043).
 *
 *   npx tsx scripts/privacy-retention.ts --dry-run
 *   npx tsx scripts/privacy-retention.ts --dry-run --json
 *   npx tsx scripts/privacy-retention.ts --enforce   # owner-approved only
 *   npx tsx scripts/privacy-retention.ts --enforce --purge-audit  # elevated maintenance only
 *
 * The module persists an audit row with counts only. This script never prints
 * row contents, emails, or request bodies.
 */
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "../src/infrastructure/db/schema";
import { migrationDatabaseUrl, postgresJsConnectionString } from "../src/infrastructure/db/urls";
import {
  retentionAuditPurgeEnabled,
  runRetention,
  retentionMode,
  type RetentionMode,
} from "../src/modules/privacy/retention";

function parseArgs(argv: string[]): {
  mode: RetentionMode;
  json: boolean;
  batch?: number;
  auditPurge: boolean;
} {
  const json = argv.includes("--json");
  const enforce = argv.includes("--enforce");
  const dry = argv.includes("--dry-run");
  if (enforce && dry) throw new Error("Choose --dry-run or --enforce, not both");
  const mode: RetentionMode = enforce ? "enforce" : "dry_run";
  const batchIndex = argv.indexOf("--batch");
  const batch = batchIndex >= 0 ? Number(argv[batchIndex + 1]) : undefined;
  return { mode: mode ?? retentionMode(), json, batch, auditPurge: argv.includes("--purge-audit") };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const envOptIn = retentionAuditPurgeEnabled(process.env);
  const auditPurge = args.auditPurge && envOptIn;
  if (args.mode === "enforce") {
    console.warn(
      "[retention] ENFORCE mode: rows will be deleted/anonymized. Ensure owner sign-off and a recorded dry-run.",
    );
  }
  if (args.auditPurge !== envOptIn) {
    console.warn(
      "[retention] audit purge requires both --purge-audit and RETENTION_AUDIT_PURGE=1; keeping audit rows.",
    );
  }
  if (auditPurge && args.mode !== "enforce") {
    console.warn("[retention] audit purge only applies with --enforce; ignoring it.");
  }
  if (auditPurge && args.mode === "enforce") {
    console.warn(
      "[retention] audit purge uses the direct/elevated maintenance credential; a least-privilege role reports rows as skipped.",
    );
  }

  const client = postgres(postgresJsConnectionString(migrationDatabaseUrl()), {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });
  let result: Awaited<ReturnType<typeof runRetention>>;
  try {
    result = await runRetention({
      mode: args.mode,
      batchSize: args.batch,
      auditPurge,
      database: drizzle(client, { schema }),
    });
  } finally {
    await client.end({ timeout: 2 });
  }
  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log(`[retention] mode=${result.mode} ranAt=${result.ranAt} batch=${result.batchSize}`);
  for (const [table, counts] of Object.entries(result.tables)) {
    if (!counts) continue;
    const note = counts.note ? ` (${counts.note})` : "";
    console.log(
      `[retention] ${table.padEnd(24)} due=${counts.due} applied=${counts.applied} skipped=${counts.skipped}${note}`,
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
