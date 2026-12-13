#!/usr/bin/env npx tsx
/**
 * Release preflight (ISS-128 §B/C).
 *
 * Runs before any migration: env contract, direct migration URL, schema drift,
 * phase/destructive plan, pending contract, verification debt, and legal
 * readiness (actual database checks, ISS-126). The applied-migration count is
 * read here for the plan; the post-migration count is verified separately.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { checkEnvContract, type EnvMap } from "../check-env-contract";
import type { AuditCheck } from "../release-audit/types";
import { checkPreflightLegal } from "./legal-preflight";
import { checkVerificationDebt } from "../check-verification-debt";
import { readMigrationPlan, type MigrationPlan } from "../migrations/plan";
import { isFreshEmptyDatabaseUrl } from "../../src/infrastructure/db/fresh-database";
import {
  hasExplicitMigrationDatabaseUrl,
  isPooledDatabaseUrl,
  migrationDatabaseUrl,
  postgresJsConnectionString,
} from "../../src/infrastructure/db/urls";
import { releaseDir, updateState } from "./state";

type Status = "pass" | "fail" | "warn" | "skip";

interface Check {
  name: string;
  severity: "block" | "warn";
  status: Status;
  detail: string;
}

const PROD_ENV_MAP: Record<string, string> = {
  PROD_DATABASE_URL: "DATABASE_URL",
  PROD_NEXT_PUBLIC_APP_URL: "NEXT_PUBLIC_APP_URL",
  PROD_APP_URL: "APP_URL",
  PROD_STRIPE_SECRET_KEY: "STRIPE_SECRET_KEY",
  PROD_STRIPE_WEBHOOK_SECRET: "STRIPE_WEBHOOK_SECRET",
  PROD_CONEKTA_PRIVATE_KEY: "CONEKTA_PRIVATE_KEY",
  PROD_CONEKTA_WEBHOOK_SECRET: "CONEKTA_WEBHOOK_SECRET",
  PROD_CRON_SECRET: "CRON_SECRET",
  PROD_S3_ENDPOINT: "S3_ENDPOINT",
  PROD_S3_ACCESS_KEY_ID: "S3_ACCESS_KEY_ID",
  PROD_S3_SECRET_ACCESS_KEY: "S3_SECRET_ACCESS_KEY",
  PROD_S3_BUCKET_NAME: "S3_BUCKET_NAME",
  PROD_SMTP_HOST: "SMTP_HOST",
  PROD_SMTP_PORT: "SMTP_PORT",
  // ISS-127: production email is Resend with a verified sender, a contact
  // destination, and a signing secret for unsubscribe links. The env contract
  // blocks without them, so they must be promotable from the GitHub
  // environment rather than assumed present.
  PROD_RESEND_API_KEY: "RESEND_API_KEY",
  PROD_EMAIL_FROM: "EMAIL_FROM",
  PROD_EMAIL_REPLY_TO: "EMAIL_REPLY_TO",
  PROD_CONTACT_EMAIL: "CONTACT_EMAIL",
  PROD_UNSUBSCRIBE_SECRET: "UNSUBSCRIBE_SECRET",
  PROD_EMAIL_PROVIDER: "EMAIL_PROVIDER",
  PROD_EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "EMAIL_ALLOW_MAILPIT_IN_PRODUCTION",
  PROD_LLM_API_KEY: "LLM_API_KEY",
  PROD_LLM_MODEL: "LLM_MODEL",
  PROD_LLM_BASE_URL: "LLM_BASE_URL",
  PROD_SENTRY_DSN: "SENTRY_DSN",
  PROD_ANALYTICS_ID: "ANALYTICS_ID",
};

export function mappedProductionEnv(env: EnvMap = process.env): EnvMap {
  const mapped: EnvMap = { ...env };
  for (const [productionName, runtimeName] of Object.entries(PROD_ENV_MAP)) {
    if (env[productionName]) mapped[runtimeName] = env[productionName];
  }
  if (env.PROD_DATABASE_URL_UNPOOLED) {
    mapped.DATABASE_URL_UNPOOLED = env.PROD_DATABASE_URL_UNPOOLED;
  }
  return mapped;
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function block(name: string, status: Status, detail: string): Check {
  return { name, severity: "block", status, detail };
}

function warn(name: string, status: Status, detail: string): Check {
  return { name, severity: "warn", status, detail };
}

function run(command: string, args: string[]): void {
  execFileSync(command, args, {
    stdio: "pipe",
    env: { ...process.env, CI: "true" },
  });
}

function checkDrift(): Check {
  try {
    run("npm", ["run", "db:generate", "--", "--name", "ci-drift-check"]);
    run("git", ["diff", "--exit-code", "--", "drizzle/"]);
    const porcelain = execFileSync("git", ["status", "--porcelain", "--", "drizzle/"], {
      encoding: "utf8",
    }).trim();
    if (porcelain) {
      return block("schema-drift", "fail", `untracked/changed drizzle files: ${porcelain}`);
    }
    return block("schema-drift", "pass", "db:generate produced no drift");
  } catch {
    return block("schema-drift", "fail", "schema drift detected; regenerate and commit drizzle/");
  }
}

export function evaluateAppliedJournalPrefix(
  journalEntries: { idx: number; tag: string; when?: number }[],
  sqlFiles: ReadonlyMap<string, string>,
  appliedRows: { hash: string; created_at: string | number }[],
  expectedAppliedCount: number,
): { ok: boolean; detail: string } {
  if (appliedRows.length !== expectedAppliedCount) {
    return {
      ok: false,
      detail: "applied migration count changed during application-first preflight",
    };
  }
  if (appliedRows.length > journalEntries.length) {
    return { ok: false, detail: "database has more applied migrations than the selected journal" };
  }
  for (const [index, applied] of appliedRows.entries()) {
    const entry = journalEntries[index];
    const migrationSql = entry ? sqlFiles.get(entry.tag) : undefined;
    if (!entry || entry.idx !== index || migrationSql === undefined) {
      return {
        ok: false,
        detail: `applied migration prefix is incomplete at journal index ${index}`,
      };
    }
    const expectedHash = createHash("sha256").update(migrationSql).digest("hex");
    if (
      applied.hash !== expectedHash ||
      (entry.when !== undefined && String(applied.created_at) !== String(entry.when))
    ) {
      return { ok: false, detail: `applied migration prefix differs at ${entry.tag}` };
    }
  }
  return { ok: true, detail: `verified ${appliedRows.length} applied journal entries and hashes` };
}

async function verifyAppliedJournalPrefix(
  root: string,
  url: string,
  expectedAppliedCount: number,
): Promise<{ ok: boolean; detail: string }> {
  const drizzleDir = path.join(root, "drizzle");
  const journal = JSON.parse(
    fs.readFileSync(path.join(drizzleDir, "meta", "_journal.json"), "utf8"),
  ) as { entries: { idx: number; tag: string; when?: number }[] };
  const sqlFiles = new Map(
    fs
      .readdirSync(drizzleDir)
      .filter((name) => name.endsWith(".sql"))
      .map((name) => [
        name.replace(/\.sql$/, ""),
        fs.readFileSync(path.join(drizzleDir, name), "utf8"),
      ]),
  );
  const client = postgres(postgresJsConnectionString(url), {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });
  try {
    const rows = await client<{ hash: string; created_at: string }[]>`
      select hash, created_at from drizzle.__drizzle_migrations order by created_at, id
    `;
    return evaluateAppliedJournalPrefix(journal.entries, sqlFiles, rows, expectedAppliedCount);
  } finally {
    await client.end();
  }
}

export function isMissingMigrationsTable(error: unknown): boolean {
  return Boolean(
    error && typeof error === "object" && (error as { code?: string }).code === "42P01",
  );
}

async function appliedCount(url: string): Promise<number> {
  const sql = postgres(postgresJsConnectionString(url), {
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

/** Preserve nonblocking email transport exceptions in both console and JSON output. */
export function emailTransportWarning(checks: AuditCheck[]): Check | null {
  const transport = checks.find(
    (entry) => entry.check === "email-transport" && entry.status === "warn",
  );
  return transport ? warn("email-transport", "warn", transport.detail) : null;
}

/**
 * The normal contract run requires the expand release to be live first. A
 * database that fell several releases behind can have a contract in the middle
 * of the pending journal: the normal release blocks on the contract and the
 * contract run blocks on the expand migrations around it. Catch-up is an
 * explicit, approved exception that applies the whole pending chain (expand,
 * contract, expand) in one maintenance window after a backup. It is never the
 * default.
 */
export function evaluatePendingExpand(
  plan: Pick<MigrationPlan, "expand">,
  options: { contractOnly: boolean; allowExpandCatchup: boolean },
): { status: "pass" | "fail"; detail: string } | null {
  if (!options.contractOnly) return null;
  if (plan.expand.length === 0) {
    return { status: "pass", detail: "no pending expand migrations" };
  }
  if (options.allowExpandCatchup) {
    return {
      status: "pass",
      detail: `catch-up approved: ${plan.expand.length} pending expand migration(s) apply in the same maintenance window: ${plan.expand.join(", ")}`,
    };
  }
  return {
    status: "fail",
    detail: `pending expand migrations: ${plan.expand.join(", ")}; release the code first or approve contract catch-up`,
  };
}

/**
 * The application-first booking cutover deploys code before the contract. It
 * may also apply pending expand migrations first, as long as the booking
 * contract is the only pending contract and every expand precedes it; expands
 * that sit after the contract cannot be applied without crossing it.
 */
export function evaluateApplicationFirstContractRelease(
  plan: Pick<MigrationPlan, "applied" | "pending" | "expand" | "contract">,
  options: { dryRun: boolean; contractOnly: boolean; freshEmpty: boolean },
): { status: "pass" | "fail" | "skip"; detail: string; deferContractMigrations: boolean } {
  const fail = (detail: string) => ({
    status: "fail" as const,
    detail,
    deferContractMigrations: false,
  });
  if (options.contractOnly) {
    return fail("application-first mode cannot be combined with --contract-only");
  }
  if (options.dryRun) {
    return {
      status: "skip",
      detail: "dry-run: application-first database state is not release clearance",
      deferContractMigrations: false,
    };
  }
  if (options.freshEmpty || plan.applied === 0) {
    return fail("application-first mode requires an existing database with applied migrations");
  }
  const booking = "0021_booking_valid_time_range";
  const otherContracts = plan.contract.filter((tag) => tag !== booking);
  if (
    otherContracts.length > 0 ||
    !plan.contract.includes(booking) ||
    plan.pending.at(-1) !== booking
  ) {
    return fail(
      `application-first mode requires ${booking} as the only pending contract and as the last pending migration; pending: ${plan.pending.join(", ") || "(none)"}`,
    );
  }
  const expands = plan.expand.length;
  return {
    status: "pass",
    detail:
      expands > 0
        ? `existing database verified; ${expands} pending expand migration(s) apply before the deferred booking contract ${booking}`
        : "existing database verified; only booking contract migration 0021 is pending and will remain unapplied for this release",
    deferContractMigrations: true,
  };
}

/**
 * A fresh install applies the entire chain — including contract entries — as
 * its initial schema; there is no prior data or running code to protect. A
 * dry-run does not read the database, so it reports the pending contract as a
 * skip rather than pretending it is clearance.
 */
export function evaluatePendingContract(
  plan: Pick<MigrationPlan, "contract">,
  options: { dryRun: boolean; contractOnly: boolean; freshEmpty: boolean },
): { status: "pass" | "fail" | "skip"; detail: string } {
  if (options.contractOnly) {
    return plan.contract.length > 0
      ? { status: "pass", detail: `contract migrations: ${plan.contract.join(", ")}` }
      : { status: "fail", detail: "no pending contract migrations" };
  }
  if (options.dryRun && plan.contract.length > 0) {
    return {
      status: "skip",
      detail:
        "dry-run: applied count not read; pending contract cannot be evaluated; not release clearance",
    };
  }
  if (plan.contract.length === 0) {
    return { status: "pass", detail: "no pending contract migrations" };
  }
  if (options.freshEmpty) {
    return {
      status: "pass",
      detail: `fresh empty database: contract migrations are part of the initial schema: ${plan.contract.join(", ")}`,
    };
  }
  return {
    status: "fail",
    detail: `pending contract migrations: ${plan.contract.join(", ")}; use contract-migration.yml`,
  };
}

export async function runPreflight(
  root: string,
  options: {
    dryRun?: boolean;
    contractOnly?: boolean;
    allowExpandCatchup?: boolean;
    applicationFirstContract?: boolean;
    env?: EnvMap;
  } = {},
): Promise<{
  checks: Check[];
  plan: MigrationPlan;
  journalHash: string;
  deferContractMigrations: boolean;
  ok: boolean;
}> {
  const env = mappedProductionEnv(options.env);
  const checks: Check[] = [];

  const contractChecks = checkEnvContract(env);
  const blocking = contractChecks.filter(
    (entry) => entry.severity === "block" && entry.status === "fail",
  );
  checks.push(
    blocking.length === 0
      ? block("env-contract", "pass", "production env contract passed")
      : block(
          "env-contract",
          "fail",
          blocking.map((entry) => `${entry.check}: ${entry.detail}`).join("; "),
        ),
  );

  const emailWarning = emailTransportWarning(contractChecks);
  if (emailWarning) checks.push(emailWarning);

  // Audit G-R04: the workflow gate is a repository variable. The preflight runs
  // inside the gated workflow, so a missing value is a configuration warning,
  // not a reason to deploy: the manual checklist in OPERATIONS.md remains.
  const releaseGate = env.RELEASE_GATE_ENABLED ?? process.env.RELEASE_GATE_ENABLED;
  checks.push(
    releaseGate === "true"
      ? block(
          "SEC-C-release-gate",
          "pass",
          "RELEASE_GATE_ENABLED=true; the protected production environment and secrets are required by the workflow",
        )
      : warn(
          "SEC-C-release-gate",
          "warn",
          "RELEASE_GATE_ENABLED is not true; confirm the production environment, required secrets and manual checklist in OPERATIONS.md before deploying",
        ),
  );

  const explicitUrl = hasExplicitMigrationDatabaseUrl(env);
  const migrationUrl = migrationDatabaseUrl(env);
  if (!explicitUrl) {
    checks.push(
      options.dryRun
        ? warn("migration-url", "skip", "dry-run: no migration URL configured")
        : block("migration-url", "fail", "DATABASE_URL_UNPOOLED (or DATABASE_URL) is missing"),
    );
  } else if (isPooledDatabaseUrl(migrationUrl)) {
    checks.push(
      block(
        "migration-url",
        "fail",
        "migration URL resolves to a pooled endpoint; set DATABASE_URL_UNPOOLED",
      ),
    );
  } else {
    checks.push(block("migration-url", "pass", "direct migration URL configured"));
  }

  checks.push(checkDrift());
  // Audit G-S02: /spec and /spec/agent are public by default. Not a block
  // (ISS-119 deliberately exposes them), but operators must opt in knowingly.
  checks.push(
    env.SPEC_PUBLIC_ENABLED === "true"
      ? warn(
          "SEC-B-spec-public",
          "warn",
          "SPEC_PUBLIC_ENABLED=true: /spec and /spec/agent are publicly readable",
        )
      : warn("SEC-B-spec-public", "pass", "agent spec is not public"),
  );

  let applied = 0;
  if (options.dryRun) {
    checks.push(warn("applied-count", "skip", "dry-run: applied count not read"));
  } else if (explicitUrl && !isPooledDatabaseUrl(migrationUrl)) {
    try {
      applied = await appliedCount(migrationUrl);
    } catch (error) {
      if (isMissingMigrationsTable(error)) {
        // First deployment: the migrations table does not exist yet. That is
        // zero applied migrations, not an audit failure.
        applied = 0;
      } else {
        checks.push(block("applied-count", "fail", "could not read drizzle.__drizzle_migrations"));
      }
    }
  }

  const plan = readMigrationPlan(root, applied);
  checks.push(
    plan.missingPhase.length === 0
      ? block("migration-phase", "pass", "every non-legacy migration declares a phase")
      : block("migration-phase", "fail", `missing phase: ${plan.missingPhase.join(", ")}`),
  );

  if (options.applicationFirstContract) {
    if (options.dryRun) {
      checks.push(
        warn("applied-journal-prefix", "skip", "dry-run: applied journal prefix not read"),
      );
    } else if (explicitUrl && !isPooledDatabaseUrl(migrationUrl)) {
      try {
        const prefix = await verifyAppliedJournalPrefix(root, migrationUrl, applied);
        checks.push(block("applied-journal-prefix", prefix.ok ? "pass" : "fail", prefix.detail));
      } catch {
        checks.push(
          block(
            "applied-journal-prefix",
            "fail",
            "could not verify the applied journal prefix and hashes",
          ),
        );
      }
    } else {
      checks.push(
        block(
          "applied-journal-prefix",
          "fail",
          "direct migration URL is required to verify the applied journal prefix",
        ),
      );
    }
  }

  const pendingExpand = evaluatePendingExpand(plan, {
    contractOnly: Boolean(options.contractOnly),
    allowExpandCatchup: Boolean(options.allowExpandCatchup),
  });
  if (pendingExpand) {
    checks.push(block("pending-expand", pendingExpand.status, pendingExpand.detail));
    if (options.allowExpandCatchup && plan.expand.length > 0) {
      checks.push(
        warn(
          "contract-catchup",
          "warn",
          `approved catch-up window: expand and contract migrations apply together; verify old-code compatibility and keep the backup`,
        ),
      );
    }
  }

  let freshEmpty = false;
  if (
    !options.dryRun &&
    !options.contractOnly &&
    plan.contract.length > 0 &&
    applied === 0 &&
    explicitUrl &&
    !isPooledDatabaseUrl(migrationUrl)
  ) {
    try {
      freshEmpty = await isFreshEmptyDatabaseUrl(migrationUrl);
    } catch {
      // Leave false: a failed probe must not grant the fresh-install exception.
      freshEmpty = false;
    }
  }

  const pendingContract = options.applicationFirstContract
    ? evaluateApplicationFirstContractRelease(plan, {
        dryRun: Boolean(options.dryRun),
        contractOnly: Boolean(options.contractOnly),
        freshEmpty,
      })
    : evaluatePendingContract(plan, {
        dryRun: Boolean(options.dryRun),
        contractOnly: Boolean(options.contractOnly),
        freshEmpty,
      });
  checks.push(block("pending-contract", pendingContract.status, pendingContract.detail));

  const debtPath = path.join(root, "docs", "planning", "VERIFICATION-DEBT.md");
  if (fs.existsSync(debtPath)) {
    const debt = checkVerificationDebt(fs.readFileSync(debtPath, "utf8"));
    checks.push(
      debt.status === "fail"
        ? block("verification-debt", "fail", debt.detail)
        : block("verification-debt", "pass", debt.detail),
    );
  } else {
    checks.push(warn("verification-debt", "skip", "VERIFICATION-DEBT.md not found"));
  }

  if (options.dryRun) {
    checks.push(
      warn("legal-readiness", "skip", "dry-run: legal DB not read; this is not release clearance"),
    );
  } else {
    const legal = await checkPreflightLegal(root, env, plan);
    checks.push(...legal.map(({ check, ...entry }) => ({ ...entry, name: check })));
  }

  const journalHash = createHash("sha256")
    .update(fs.readFileSync(path.join(root, "drizzle", "meta", "_journal.json")))
    .digest("hex");

  return {
    checks,
    plan,
    journalHash,
    deferContractMigrations: Boolean(
      options.applicationFirstContract &&
      "deferContractMigrations" in pendingContract &&
      pendingContract.deferContractMigrations,
    ),
    ok: !checks.some((entry) => entry.severity === "block" && entry.status === "fail"),
  };
}

async function main(): Promise<void> {
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG;
  const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA ?? "unknown";
  const dryRun = process.argv.includes("--dry-run");
  const contractOnly = process.argv.includes("--contract-only");
  const applicationFirstContract = process.argv.includes("--application-first-contract");
  const allowExpandCatchup =
    process.argv.includes("--allow-expand-catchup") ||
    process.env.ALLOW_CONTRACT_EXPAND_CATCHUP === "true";

  if (!tag) {
    console.error("[release:preflight] --tag is required");
    process.exit(1);
  }

  const result = await runPreflight(process.cwd(), {
    dryRun,
    contractOnly,
    allowExpandCatchup,
    applicationFirstContract,
  });
  fs.mkdirSync(releaseDir(tag), { recursive: true });
  fs.writeFileSync(
    path.join(releaseDir(tag), "preflight.json"),
    `${JSON.stringify(result, null, 2)}\n`,
    "utf8",
  );
  updateState(tag, sha, {
    migrationPlan: result.plan,
    journalHash: result.journalHash,
    appliedCount: result.plan.applied,
    applicationFirstContract: applicationFirstContract,
    ...(result.deferContractMigrations
      ? { contractMigrationStatus: "deferred" as const }
      : contractOnly
        ? {}
        : { contractMigrationStatus: "none" as const }),
  });

  for (const entry of result.checks) {
    const line = `[${entry.status.toUpperCase()}] ${entry.name} (${entry.severity}): ${entry.detail}`;
    if (entry.status === "fail") console.error(line);
    else console.log(line);
  }

  if (!result.ok) {
    console.error("[release:preflight] FAILED");
    process.exit(1);
  }
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `defer_contract_migrations=${result.deferContractMigrations}\n`,
      "utf8",
    );
  }
  console.log("[release:preflight] passed");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[release:preflight] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
