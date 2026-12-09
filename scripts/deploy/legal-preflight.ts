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

/** Pre-backup ONLY: defer absent legal tables when the target is provably either
 * (a) a completely empty database with no public relations and no applied journal,
 * or (b) a verified applied-prefix whose hashes/timestamps match the committed
 * journal and still needs the legal expand migration. Outages, permission
 * errors, partial schema, a non-empty database without a journal, missing
 * settings after migration and live readiness failures are never interpreted as
 * a bootstrap or as demo. The ordinary checker/post-migration gate has no such
 * exception. */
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
              public_tables: number;
            }[]
          >`select to_regclass('public.legal_settings')::text as settings,
          to_regclass('public.legal_documents')::text as documents,
          to_regclass('public.legal_document_versions')::text as versions,
          to_regclass('drizzle.__drizzle_migrations')::text as journal,
          (select count(*)::int
            from pg_class c
            join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public'
              and c.relkind in ('r', 'p', 'v', 'm', 'f')) as public_tables`;
          if (!tables || tables.settings || tables.documents || tables.versions) {
            throw new Error("Pending legal migration has unexpected existing schema");
          }
          if (!tables.journal) {
            // A genuinely new database has no public relations, no journal, and
            // a plan that starts at zero. Anything else is an ambiguous schema
            // and must not be mistaken for a bootstrap.
            if (plan.applied === 0 && tables.public_tables === 0) {
              return "fresh" as const;
            }
            throw new Error("Applied journal is absent; bootstrap is not proven");
          }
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
          return "prefix" as const;
        },
      );
      if (bootstrap === "fresh") {
        return [
          {
            check: "legal-bootstrap-readiness",
            severity: "warn",
            status: "skip",
            detail: `Empty database: no public relations and no applied journal; verified fresh bootstrap with ${LEGAL_BOOTSTRAP} pending. Defer until AFTER backup, expand migrations and seed; mandatory post-migration legal gate must pass before deploy.`,
          },
        ];
      }
      if (bootstrap === "prefix") {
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
