import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { checkLegalCompliance } from "../check-legal-compliance";
import type { MigrationPlan } from "../migrations/plan";
import type { AuditCheck } from "../release-audit/types";
import {
  hasExplicitMigrationDatabaseUrl,
  isPooledDatabaseUrl,
  migrationDatabaseUrl,
} from "../../src/infrastructure/db/urls";

const LEGAL_BOOTSTRAP = "0007_legal_documents";

/** Pre-backup ONLY: defer absent legal tables when the actual applied journal
 * is a verified prefix that still needs the legal expand migration. Outages,
 * permission errors, partial schema, missing settings after migration and live
 * readiness failures are never interpreted as a bootstrap or as demo.
 * The ordinary checker/post-migration gate has no such exception. */
export async function checkPreflightLegal(
  root: string,
  env: Record<string, string | undefined>,
  plan: MigrationPlan,
): Promise<AuditCheck[]> {
  const url = migrationDatabaseUrl(env);
  if (
    plan.expand.includes(LEGAL_BOOTSTRAP) &&
    plan.pending.includes(LEGAL_BOOTSTRAP) &&
    hasExplicitMigrationDatabaseUrl(env) &&
    !isPooledDatabaseUrl(url)
  ) {
    const client = postgres(url, {
      max: 1,
      prepare: false,
      connect_timeout: 5,
      onnotice: () => {},
      connection: { statement_timeout: 10000, default_transaction_read_only: true },
    });
    try {
      const bootstrap = await client.begin(
        "isolation level repeatable read read only",
        async (sql) => {
          const [tables] = await sql<
            {
              settings: string | null;
              documents: string | null;
              versions: string | null;
              journal: string | null;
            }[]
          >`select to_regclass('legal_settings')::text as settings,
          to_regclass('legal_documents')::text as documents,
          to_regclass('legal_document_versions')::text as versions,
          to_regclass('drizzle.__drizzle_migrations')::text as journal`;
          if (!tables || tables.settings || tables.documents || tables.versions) {
            throw new Error("Pending legal migration has unexpected existing schema");
          }
          if (!tables.journal)
            throw new Error("Applied journal is absent; bootstrap is not proven");
          const applied = await sql<
            { hash: string; created_at: string }[]
          >`select hash, created_at from drizzle.__drizzle_migrations order by created_at, id`;
          const journal = JSON.parse(
            fs.readFileSync(path.join(root, "drizzle/meta/_journal.json"), "utf8"),
          ) as {
            entries: { idx: number; tag: string; when: number }[];
          };
          const legal = journal.entries.find((entry) => entry.tag === LEGAL_BOOTSTRAP);
          if (!legal || applied.length !== plan.applied || applied.length > legal.idx) {
            throw new Error("Unverified legal bootstrap journal");
          }
          for (const [index, migration] of applied.entries()) {
            const entry = journal.entries[index];
            if (
              !entry ||
              entry.idx !== index ||
              String(entry.when) !== String(migration.created_at)
            ) {
              throw new Error("Unverified applied prefix");
            }
            const hash = createHash("sha256")
              .update(fs.readFileSync(path.join(root, "drizzle", `${entry.tag}.sql`)))
              .digest("hex");
            if (hash !== migration.hash) throw new Error("Unverified migration hash");
          }
          return true;
        },
      );
      if (bootstrap) {
        return [
          {
            check: "legal-bootstrap-readiness",
            severity: "warn",
            status: "skip",
            detail: `Legal tables absent; verified ${plan.applied}/${plan.journalCount} applied journal prefix with ${LEGAL_BOOTSTRAP} pending. Defer until AFTER backup, expand migrations and seed; mandatory post-migration legal gate must pass before deploy.`,
          },
        ];
      }
    } catch {
      return [
        {
          check: "legal-bootstrap-readiness",
          severity: "block",
          status: "fail",
          detail:
            "Cannot prove legal bootstrap state from reachable database and matching applied journal; no deferral allowed",
        },
      ];
    } finally {
      await client.end({ timeout: 2 });
    }
  }
  return checkLegalCompliance(env);
}
