#!/usr/bin/env npx tsx
/**
 * Backup restore entry point (ISS-159 / GLOBAL-AUDIT G-D01).
 *
 * Two modes:
 *   --from-branch <neon-branch-id>  resolve a Neon branch and verify it
 *   --from-dump <path[.gpg]>        decrypt + pg_restore into a scratch DB
 *
 * Refuses the production endpoint unless --force. The production identity is
 * required for an executable restore and pooled/direct Neon endpoints are
 * canonicalized before comparison. Credentials are passed through the PG*
 * environment, never as command arguments, and subprocess errors are redacted.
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
  neonDatabase?: string;
  neonRole?: string;
  neonPooled: boolean;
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

export interface PgEnvironment {
  PGHOST: string;
  PGPORT?: string;
  PGDATABASE: string;
  PGUSER: string;
  PGPASSWORD?: string;
  PGSSLMODE?: string;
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
    neonDatabase: argValue(argv, "--neon-database"),
    neonRole: argValue(argv, "--neon-role"),
    neonPooled: argv.includes("--neon-pooled"),
    tag: argValue(argv, "--tag"),
    dryRun: argv.includes("--dry-run"),
    force: argv.includes("--force"),
  };
}

export interface DatabaseIdentity {
  host: string;
  database: string;
}

/** Canonicalize a Postgres URL. Neon's pooled and direct endpoints share the
 * same database but differ by a `-pooler` hostname marker; strip it for the
 * production-equivalence comparison. Ports are ignored (hostname only). */
export function databaseIdentity(url: string): DatabaseIdentity {
  try {
    const parsed = new URL(url);
    return {
      host: parsed.hostname.toLowerCase().replace(/-pooler(?=\.|$)/, ""),
      database: parsed.pathname.replace(/^\//, ""),
    };
  } catch {
    return { host: "", database: "" };
  }
}

export function databaseName(url: string): string {
  return databaseIdentity(url).database;
}

export function databaseHost(url: string): string {
  return databaseIdentity(url).host;
}

/** All configured production identities, explicit production variables first. */
export function productionDatabaseUrls(
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): string[] {
  const values = [
    env.PROD_DATABASE_URL,
    env.PROD_DATABASE_URL_UNPOOLED,
    env.DATABASE_URL_UNPOOLED,
    env.DATABASE_URL,
  ];
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

/** Convenience: the highest-priority configured production identity. */
export function productionDatabaseUrl(
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): string | undefined {
  return productionDatabaseUrls(env)[0];
}

/** Pure safety decision so the production guard is unit-tested without a DB. */
export function assertSafeTarget(input: {
  targetUrl: string;
  productionUrls?: string[];
  force: boolean;
  requireProduction?: boolean;
}): { allowed: boolean; reason: string } {
  const target = databaseIdentity(input.targetUrl);
  const identities = (input.productionUrls ?? [])
    .map((url) => databaseIdentity(url))
    .filter((identity) => identity.host && identity.database);

  if (identities.length === 0) {
    return input.requireProduction
      ? {
          allowed: false,
          reason:
            "production database identity is required for an executable restore; set PROD_DATABASE_URL, PROD_DATABASE_URL_UNPOOLED or DATABASE_URL_UNPOOLED",
        }
      : { allowed: true, reason: "production database identity is unknown; dry-run only" };
  }

  const matched = identities.find(
    (production) => target.host === production.host && target.database === production.database,
  );
  if (matched) {
    return input.force
      ? {
          allowed: true,
          reason: `production endpoint '${matched.host}/${matched.database}' explicitly forced`,
        }
      : {
          allowed: false,
          reason: `target is a configured production endpoint '${matched.host}/${matched.database}'; pass --force only for an approved restore`,
        };
  }
  return {
    allowed: true,
    reason: `target '${target.host}/${target.database || "unknown"}' is not a configured production endpoint`,
  };
}

/** Absolute row-count difference inside a percentage of the baseline (min 1). */
export function withinTolerance(expected: number, actual: number, tolerancePct: number): boolean {
  if (!Number.isFinite(expected) || !Number.isFinite(actual)) return false;
  const allowed = Math.max(1, Math.ceil((Math.abs(expected) * tolerancePct) / 100));
  return Math.abs(actual - expected) <= allowed;
}

/** Validate a baseline before trusting it as acceptance evidence. */
export function validateBaseline(input: unknown): BaselineCounts {
  if (!input || typeof input !== "object") throw new Error("baseline must be a JSON object");
  const source = input as Record<string, unknown>;
  const result: BaselineCounts = {};
  for (const key of ["orders", "bookings", "users"] as const) {
    if (source[key] === undefined) continue;
    const value = source[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
      throw new Error(`baseline.${key} must be a non-negative integer`);
    }
    result[key] = value;
  }
  if (Object.keys(result).length === 0) {
    throw new Error("baseline must include at least one of orders/bookings/users");
  }
  return result;
}

/** PG* variables keep credentials out of command arguments and process titles. */
export function pgEnvironment(url: string): PgEnvironment {
  const parsed = new URL(url);
  const environment: PgEnvironment = {
    PGHOST: parsed.hostname,
    PGDATABASE: parsed.pathname.replace(/^\//, ""),
    PGUSER: decodeURIComponent(parsed.username),
  };
  if (parsed.port) environment.PGPORT = parsed.port;
  if (parsed.password) environment.PGPASSWORD = decodeURIComponent(parsed.password);
  const sslmode = parsed.searchParams.get("sslmode");
  if (sslmode) environment.PGSSLMODE = sslmode;
  return environment;
}

/** Remove credentials from any error text before logging it. */
export function redactSecrets(text: string): string {
  return text
    .replace(/(postgres(?:ql)?:\/\/[^:\s/@]+:)([^@\s]+)(@)/gi, "$1***$3")
    .replace(/(PGPASSWORD=)([^\s]+)/gi, "$1***");
}

function requireEnv(name: string, env: Record<string, string | undefined> = process.env): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function neon<T>(
  pathname: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const response = await fetchImpl(`https://console.neon.tech/api/v2${pathname}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error(`Neon API ${pathname} failed (${response.status})`);
  return (await response.json()) as T;
}

/** Neon's connection URI endpoint is project-scoped; branch/database/role are
 * query parameters. The branch-scoped path is not part of the API contract. */
export function buildConnectionUriPath(
  projectId: string,
  branchId: string,
  options: { databaseName?: string; roleName?: string; pooled?: boolean } = {},
): string {
  const params = new URLSearchParams({ branch_id: branchId });
  if (options.databaseName) params.set("database_name", options.databaseName);
  if (options.roleName) params.set("role_name", options.roleName);
  params.set("pooled", String(options.pooled ?? false));
  return `/projects/${encodeURIComponent(projectId)}/connection_uri?${params.toString()}`;
}

export async function resolveBranchUrl(
  branchId: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  options: { databaseName?: string; roleName?: string; pooled?: boolean } = {},
): Promise<string> {
  const token = requireEnv("NEON_API_KEY", env);
  const projectId = requireEnv("NEON_PROJECT_ID", env);
  const branch = await neon<{ branch?: { current_state?: string } }>(
    `/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchId)}`,
    token,
    fetchImpl,
  );
  const state = branch.branch?.current_state;
  if (state && state !== "ready") {
    throw new Error(`Neon branch ${branchId} is ${state}, not ready`);
  }
  const connection = await neon<{ uri?: string }>(
    buildConnectionUriPath(projectId, branchId, options),
    token,
    fetchImpl,
  );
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

export interface PgRestoreInvocation {
  command: "pg_restore";
  args: string[];
  env: NodeJS.ProcessEnv;
}

/** `pg_restore` needs `--dbname` to select direct-database mode; `PGDATABASE`
 * alone writes SQL to stdout. The database name is not a credential. */
export function buildPgRestoreInvocation(dumpPath: string, targetUrl: string): PgRestoreInvocation {
  const environment = pgEnvironment(targetUrl);
  return {
    command: "pg_restore",
    args: [
      "--clean",
      "--if-exists",
      "--no-owner",
      "--no-privileges",
      "--dbname",
      environment.PGDATABASE,
      dumpPath,
    ],
    env: { ...process.env, ...environment },
  };
}

function restoreDump(dumpPath: string, targetUrl: string): void {
  const invocation = buildPgRestoreInvocation(dumpPath, targetUrl);
  execFileSync(invocation.command, invocation.args, {
    stdio: "pipe",
    env: invocation.env,
  });
}

function isMissingMigrationsTable(error: unknown): boolean {
  return Boolean(
    error && typeof error === "object" && (error as { code?: string }).code === "42P01",
  );
}

async function appliedCount(url: string): Promise<number> {
  const sql = postgres(url, { max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    const rows = await sql<{ count: number }[]>`
      select count(*)::int as count from drizzle.__drizzle_migrations
    `;
    return rows[0]?.count ?? 0;
  } catch (error) {
    // A first-release backup is a pre-migration snapshot: no journal table is
    // expected. Treat it as zero applied, not as a failed restore.
    if (isMissingMigrationsTable(error)) return 0;
    throw error;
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
  const executed = input.checks.length > 0 && input.checks.every((check) => check.ok);
  const result = input.args.dryRun ? (executed ? "PLAN" : "FAIL") : executed ? "PASS" : "FAIL";
  return [
    `# Restore drill — ${input.startedAt.slice(0, 10)}`,
    "",
    `- **Mode**: ${input.args.mode}`,
    `- **Source**: ${input.args.source}`,
    `- **Tag**: ${input.args.tag ?? "none"}`,
    `- **Target database**: ${input.target || "unknown"}`,
    `- **Started**: ${input.startedAt}`,
    `- **Result**: ${result}`,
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
  const suffix = args.tag ? args.tag.replace(/[^A-Za-z0-9._-]/g, "_") : startedAt.slice(0, 10);
  const file = path.join(dir, `restore-${suffix}.md`);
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

  if (checks.length === 0) {
    checks.push({
      name: "acceptance-checks",
      ok: false,
      detail: "no verification checks were configured (expected-migrations, baseline or ready-url)",
    });
  }
  return checks;
}

async function main(): Promise<void> {
  const args = parseRestoreArgs(process.argv.slice(2));
  const startedAt = new Date().toISOString();
  const productionUrls = productionDatabaseUrls();

  let targetUrl = args.targetUrl ?? process.env.RESTORE_TARGET_URL;
  if (args.mode === "branch") {
    targetUrl = args.dryRun
      ? (targetUrl ?? `neon-branch:${args.source}`)
      : await resolveBranchUrl(args.source, process.env, fetch, {
          databaseName: args.neonDatabase,
          roleName: args.neonRole,
          pooled: args.neonPooled,
        });
  }
  if (!targetUrl) {
    throw new Error(
      "--target-url or RESTORE_TARGET_URL is required for --from-dump (scratch database must already exist)",
    );
  }

  const safety = assertSafeTarget({
    targetUrl,
    productionUrls,
    force: args.force,
    requireProduction: !args.dryRun,
  });
  if (!safety.allowed) throw new Error(safety.reason);
  if (safety.reason.includes("explicitly forced")) {
    console.warn(`[restore] WARNING: ${safety.reason}`);
  }

  const baseline = args.baselinePath
    ? validateBaseline(JSON.parse(fs.readFileSync(args.baselinePath, "utf8")))
    : null;
  const knownProduction = productionUrls.some((url) => {
    const identity = databaseIdentity(url);
    return Boolean(identity.host && identity.database);
  });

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
        ok: knownProduction,
        detail: safety.reason,
      },
    ];
    for (const check of checks)
      console.log(`[restore] ${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail}`);
    writeReport(args, databaseName(targetUrl) || `branch:${args.source}`, startedAt, checks);
    return;
  }

  if (args.expectedMigrations === undefined && !baseline && !args.readyUrl) {
    throw new Error(
      "an executable restore requires --expected-migrations, --baseline or --ready-url",
    );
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
    console.error(
      "[restore] error:",
      redactSecrets(error instanceof Error ? error.message : String(error)),
    );
    process.exit(1);
  });
}
