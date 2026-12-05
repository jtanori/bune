#!/usr/bin/env npx tsx
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "../src/infrastructure/db/schema";
import {
  hasExplicitMigrationDatabaseUrl,
  isPooledDatabaseUrl,
  migrationDatabaseUrl,
} from "../src/infrastructure/db/urls";
import { readComplianceReport } from "../src/modules/compliance/repository";
import { finishChecker, type AuditCheck } from "./release-audit/types";

/** Direct URL only; no implicit localhost, no environment-derived demo mode. */
export async function checkLegalCompliance(
  env: Record<string, string | undefined> = process.env,
): Promise<AuditCheck[]> {
  const url = migrationDatabaseUrl(env);
  if (!hasExplicitMigrationDatabaseUrl(env) || isPooledDatabaseUrl(url)) {
    return [
      {
        check: "legal-database-url",
        severity: "block",
        status: "fail",
        detail: "Explicit direct database URL required (DATABASE_URL_UNPOOLED preferred)",
      },
    ];
  }
  let client: ReturnType<typeof postgres> | undefined;
  try {
    client = postgres(url, {
      max: 1,
      prepare: false,
      connect_timeout: 5,
      onnotice: () => {},
      connection: { statement_timeout: 10000, default_transaction_read_only: true },
    });
    const report = await readComplianceReport(drizzle(client, { schema }));
    return report.checks;
  } catch {
    return [
      {
        check: "legal-database",
        severity: "block",
        status: "fail",
        detail: "Legal database unavailable; mode unknown",
      },
    ];
  } finally {
    await client?.end({ timeout: 2 });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  checkLegalCompliance()
    .then((checks) => finishChecker("Legal compliance", checks))
    .catch(() => {
      finishChecker("Legal compliance", [
        {
          check: "legal-checker",
          severity: "block",
          status: "fail",
          detail: "Legal readiness could not be evaluated",
        },
      ]);
    });
}
