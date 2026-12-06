#!/usr/bin/env npx tsx
/**
 * Backup restore entry point (ISS-159 / GLOBAL-AUDIT G-D01).
 *
 * Two modes:
 *   --from-branch <neon-branch-id>  resolve a Neon branch and verify it
 *   --from-dump <path[.gpg]>        decrypt + pg_restore into a scratch DB
 *
 * Refuses to target the production database name unless --force. Never prints
 * credentials. Post-restore checks cover applied migrations, row counts against
 * a recorded baseline, and /api/ready when a preview URL is supplied.
 *
 * This is deliberately a drill/restore tool: it does not deploy code, and it
 * does not promote a Neon branch. Promotion stays an explicit operator action
 * in the Neon console/API; this script attaches to the chosen branch and proves
 * the data is restorable and coherent.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";

export interface RestoreArgs {
  mode: "branch" | "dump";
  source: string;
  targetUrl?: string;
  expectedMigrations?: number;
  baselinePath?: string;
  tolerancePct: number;
  readyUrl?: string;
  tag?: string;
  dryRun: boolean;
  force: boolean;
}

export interface RestoreCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface BaselineCounts {
  orders?: number;
  bookings?: number;
  users?: number;
}

function argValue(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

export function parseRestoreArgs(argv: string[]): RestoreArgs {
  const branch = argValue(argv, "--from-branch");
  const dump = argValue(argv, "--from-dump");
  if ((branch && dump) || (!branch && !dump)) {
    throw new Error("pass exactly one of --from-branch or --from-dump");
  }

  const tolerance = Number(argValue(argv, "--tolerance-pct") ?? "5");
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    throw new Error("--tolerance-pct must be a non-negative number");
  }

  const expectedRaw = argValue(argv, "--expected-migrations");
  const expectedMigrations = expectedRaw === undefined ? undefined : Number(expectedRaw);
  if (
    expectedMigrations !== undefined &&
    (!Number.isInteger(expectedMigrations) || expectedMigrations < 0)
  ) {
    throw new Error("--expected-migrations must be a non-negative integer");
  }

  return {
    mode: branch ? "branch" : "dump",
    source: (branch ?? dump)!,
    targetUrl: argValue(argv, "--target-url"),
    expectedMigrations,
    baselinePath: argValue(argv, "--baseline"),
    tolerancePct: tolerance,
    readyUrl: argValue(argv, "--ready-url"),
    tag: argValue(argv, "--tag"),
    dryRun: argv.includes("--dry-run"),
    force: argv.includes("--force"),
  };
}

export function databaseName(url: string): string {
  try {
    return new URL(url).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
}

export function databaseHost(url: string): string {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return "";
  }
}

/** Pure safety decision so the production guard is unit-tested without a DB.
 * Compare the endpoint (host + database), not the database name alone: a Neon
 * branch is a different host with the same database name and is safe to verify. */
export function assertSafeTarget(input: {
  targetUrl: string;
  productionUrl?: string;
  force: boolean;
}): { allowed: boolean; reason: string } {
  const target = { host: databaseHost(input.targetUrl), database: databaseName(input.targetUrl) };
  const production = {
    host: input.productionUrl ? databaseHost(input.productionUrl) : "",
    database: input.productionUrl ? databaseName(input.productionUrl) : "",
  };
  const sameEndpoint = Boolean(
    target.host &&
    production.host &&
    target.host === production.host &&
    target.database === production.database,
  );
  if (sameEndpoint) {
    return input.force
      ? {
          allowed: true,
          reason: `production endpoint '${target.host}/${target.database}' explicitly forced`,
        }
      : {
          allowed: false,
          reason: `target is the production endpoint '${target.host}/${target.database}'; pass --force only for an approved restore`,
        };
  }
  return {
    allowed: true,
    reason: `target '${target.host}/${target.database || "unknown"}' is not the production endpoint`,
  };
}

/** Absolute row-count difference inside a percentage of the baseline (min 1). */
export function withinTolerance(expected: number, actual: number, tolerancePct: number): boolean {
  if (!Number.isFinite(expected) || !Number.isFinite(actual)) return false;
  const allowed = Math.max(1, Math.ceil((Math.abs(expected) * tolerancePct) / 100));
  return Math.abs(actual - expected) <= allowed;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function neon<T>(pathname: string, token: string): Promise<T> {
  const response = await fetch(`https://console.neon.tech/api/v2${pathname}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error(`Neon API ${pathname} failed (${response.status})`);
  return (await response.json()) as T;
}

async function resolveBranchUrl(branchId: string): Promise<string> {
  const token = requireEnv("NEON_API_KEY");
  const projectId = requireEnv("NEON_PROJECT_ID");
  const base = `/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchId)}`;
  const branch = await neon<{ branch?: { current_state?: string } }>(base, token);
  const state = branch.branch?.current_state;
  if (state && state !== "ready") {
    throw new Error(`Neon branch ${branchId} is ${state}, not ready`);
  }
  const connection = await neon<{ uri?: string }>(`${base}/connection_uri`, token);
  if (!connection.uri) throw new Error(`Neon branch ${branchId} returned no connection URI`);
  return connection.uri;
}

function decryptDump(source: string): { path: string; cleanup: boolean } {
  if (!source.endsWith(".gpg")) return { path: source, cleanup: false };
  const passphrase = requireEnv("BACKUP_PASSPHRASE");
  const decrypted = path.join(os.tmpdir(), `iss159-restore-${Date.now()}.dump`);
  execFileSync(
    "gpg",
    ["--batch", "--yes", "--decrypt", "--passphrase-fd", "0", "--output", decrypted, source],
    { input: `${passphrase}\n`, stdio: ["pipe", "pipe", "pipe"] },
  );
  return { path: decrypted, cleanup: true };
}

function restoreDump(dumpPath: string, targetUrl: string): void {
  execFileSync(
    "pg_restore",
    ["--clean", "--if-exists", "--no-owner", "--no-privileges", "--dbname", targetUrl, dumpPath],
    { stdio: "pipe" },
  );
}

async function appliedCount(url: string): Promise<number> {
  const sql = postgres(url, { max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    const rows = await sql<{ count: number }[]>`
      select count(*)::int as count from drizzle.__drizzle_migrations
    `;
    return rows[0]?.count ?? 0;
  } finally {
    await sql.end();
  }
}

async function tableCount(url: string, table: "orders" | "bookings" | "users"): Promise<number> {
  const sql = postgres(url, { max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    // Table name is a closed union, never request input.
    const rows = await sql.unsafe<{ count: number }[]>(
      `select count(*)::int as count from "${table}"`,
    );
    return rows[0]?.count ?? 0;
  } finally {
    await sql.end();
  }
}

async function checkReady(url: string): Promise<RestoreCheck> {
  try {
    const response = await fetch(`${url.replace(/\/+$/, "")}/api/ready`, {
      signal: AbortSignal.timeout(15_000),
    });
    let body: { checks?: { database?: string } } = {};
    try {
      body = (await response.json()) as typeof body;
    } catch {
      // The status check below reports without echoing the body.
    }
    return {
      name: "ready",
      ok: response.status === 200 && body.checks?.database === "ok",
      detail: `status ${response.status}, database ${body.checks?.database ?? "unknown"}`,
    };
  } catch {
    return { name: "ready", ok: false, detail: "request failed" };
  }
}

export function renderRestoreReport(input: {
  args: RestoreArgs;
  target: string;
  startedAt: string;
  checks: RestoreCheck[];
}): string {
  const passed = input.checks.every((check) => check.ok);
  return [
    `# Restore drill — ${input.startedAt.slice(0, 10)}`,
    "",
    `- **Mode**: ${input.args.mode}`,
    `- **Source**: ${input.args.source}`,
    `- **Target database**: ${input.target || "unknown"}`,
    `- **Started**: ${input.startedAt}`,
    `- **Result**: ${passed ? "PASS" : "FAIL"}`,
    `- **Dry run**: ${input.args.dryRun ? "yes" : "no"}`,
    "",
    "## Checks",
    "",
    "| Check | Result | Detail |",
    "| --- | --- | --- |",
    ...input.checks.map(
      (check) => `| ${check.name} | ${check.ok ? "PASS" : "FAIL"} | ${check.detail} |`,
    ),
    "",
  ].join("\n");
}

function writeReport(args: RestoreArgs, target: string, startedAt: string, checks: RestoreCheck[]) {
  const dir = path.join(process.cwd(), "reports", "drills");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `restore-${startedAt.slice(0, 10)}.md`);
  fs.writeFileSync(file, renderRestoreReport({ args, target, startedAt, checks }), "utf8");
  console.log(`[restore] wrote ${file}`);
}

async function verify(
  targetUrl: string,
  args: RestoreArgs,
  baseline: BaselineCounts | null,
): Promise<RestoreCheck[]> {
  const checks: RestoreCheck[] = [];

  if (args.expectedMigrations !== undefined) {
    const applied = await appliedCount(targetUrl);
    checks.push({
      name: "applied-migrations",
      ok: applied === args.expectedMigrations,
      detail: `${applied}/${args.expectedMigrations} applied`,
    });
  }

  if (baseline) {
    for (const table of ["orders", "bookings", "users"] as const) {
      const expected = baseline[table];
      if (expected === undefined) continue;
      const actual = await tableCount(targetUrl, table);
      checks.push({
        name: `rows:${table}`,
        ok: withinTolerance(expected, actual, args.tolerancePct),
        detail: `${actual} rows; baseline ${expected} (±${args.tolerancePct}%)`,
      });
    }
  }

  if (args.readyUrl) checks.push(await checkReady(args.readyUrl));
  return checks;
}

async function main(): Promise<void> {
  const args = parseRestoreArgs(process.argv.slice(2));
  const startedAt = new Date().toISOString();
  const productionUrl = process.env.PROD_DATABASE_URL ?? process.env.DATABASE_URL;

  let targetUrl = args.targetUrl;
  if (args.mode === "branch") {
    targetUrl = args.dryRun
      ? (args.targetUrl ?? `neon-branch:${args.source}`)
      : await resolveBranchUrl(args.source);
  }
  if (!targetUrl) {
    throw new Error(
      "--target-url is required for --from-dump (scratch database must already exist)",
    );
  }

  const safety = assertSafeTarget({
    targetUrl,
    productionUrl,
    force: args.force,
  });
  if (!safety.allowed) throw new Error(safety.reason);
  if (safety.reason.includes("explicitly forced")) {
    console.warn(`[restore] WARNING: ${safety.reason}`);
  }

  const baseline = args.baselinePath
    ? (JSON.parse(fs.readFileSync(args.baselinePath, "utf8")) as BaselineCounts)
    : null;

  if (args.dryRun) {
    const checks: RestoreCheck[] = [
      {
        name: "plan",
        ok: true,
        detail:
          args.mode === "branch"
            ? `attach Neon branch ${args.source}; verify data only`
            : `decrypt (if .gpg) and pg_restore into ${databaseName(targetUrl)}`,
      },
      {
        name: "production-guard",
        ok: true,
        detail: safety.reason,
      },
    ];
    for (const check of checks)
      console.log(`[restore] ${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail}`);
    writeReport(args, databaseName(targetUrl), startedAt, checks);
    return;
  }

  let decrypted: { path: string; cleanup: boolean } | null = null;
  try {
    if (args.mode === "dump") {
      decrypted = decryptDump(args.source);
      restoreDump(decrypted.path, targetUrl);
    }
    const checks = await verify(targetUrl, args, baseline);
    const target = databaseName(targetUrl);
    for (const check of checks) {
      const line = `[restore] ${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail}`;
      if (check.ok) console.log(line);
      else console.error(line);
    }
    writeReport(args, target, startedAt, checks);
    if (checks.some((check) => !check.ok)) process.exitCode = 1;
  } finally {
    if (decrypted?.cleanup && fs.existsSync(decrypted.path)) fs.rmSync(decrypted.path);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[restore] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
