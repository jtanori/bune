#!/usr/bin/env npx tsx
/**
 * Scripted ISS-159 drills (restore, rollback, N-1).
 *
 * Reads `.env.production` (or `--env`) once and passes the values to the child
 * scripts through the environment, never argv. It never prints a value: only
 * the env filename and the number of loaded keys. Refuses a git-tracked env
 * file. The scratch database URL is passed as RESTORE_TARGET_URL, not argv.
 *
 *   npx tsx scripts/drills/drill.ts restore --branch <id> --expected-migrations 7 \
 *     [--scratch-url "$RESTORE_SCRATCH_URL"] [--execute]
 *   npx tsx scripts/drills/drill.ts rollback --tag v0.1.2 --previous v0.1.1 \
 *     --previous-deployment-id <dpl> --preview-deployment-id <dpl> \
 *     --preview-url https://<preview> [--execute]
 *   npx tsx scripts/drills/drill.ts n1 --current v0.1.2 --previous v0.1.1
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseEnvFile } from "../deploy/push-env";
import { pgEnvironment, redactSecrets, resolveBranchUrl } from "../deploy/restore";

const DEFAULT_ENV = ".env.production";

/** Map the setup file's keys to the production identities the guards expect. */
export function mapProductionEnv(values: Record<string, string>): Record<string, string> {
  return {
    ...values,
    PROD_DATABASE_URL:
      values.PROD_DATABASE_URL ?? values.DATABASE_URL ?? values.DATABASE_URL_UNPOOLED ?? "",
    PROD_DATABASE_URL_UNPOOLED:
      values.PROD_DATABASE_URL_UNPOOLED ?? values.DATABASE_URL_UNPOOLED ?? "",
    PROD_APP_URL: values.PROD_APP_URL ?? values.APP_URL ?? values.NEXT_PUBLIC_APP_URL ?? "",
  };
}

function isTracked(file: string): boolean {
  try {
    execFileSync("git", ["ls-files", "--error-unmatch", "--", file], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export function loadEnvFile(file: string): Record<string, string> {
  if (!fs.existsSync(file)) {
    throw new Error(`${file} is missing; copy .env.production.example first`);
  }
  if (isTracked(file)) {
    throw new Error(`${file} is tracked by git; refusing to read secrets from it`);
  }
  const parsed = parseEnvFile(fs.readFileSync(file, "utf8"));
  if (parsed.errors.length) {
    throw new Error(`${file} has ${parsed.errors.length} parse error(s); fix it first`);
  }
  return parsed.values;
}

function argValue(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

function required(argv: string[], name: string): string {
  const value = argValue(argv, name);
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function run(command: string, args: string[], env: Record<string, string | undefined>): void {
  execFileSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } });
}

async function restore(argv: string[], envFile: string): Promise<void> {
  const branch = required(argv, "--branch");
  const expected = required(argv, "--expected-migrations");
  const execute = argv.includes("--execute");
  const scratch = argValue(argv, "--scratch-url") ?? process.env.RESTORE_SCRATCH_URL;
  const baseline = argValue(argv, "--baseline");
  const ready = argValue(argv, "--ready-url");
  const neonDatabase = argValue(argv, "--neon-database");
  const neonRole = argValue(argv, "--neon-role");

  const values = loadEnvFile(envFile);
  const childEnv = mapProductionEnv(values);
  console.log(`[drill] ${envFile}: loaded ${Object.keys(values).length} keys (values not printed)`);

  const common = ["--expected-migrations", expected, "--tag", "branch"];
  if (baseline) common.push("--baseline", baseline);
  if (ready) common.push("--ready-url", ready);
  if (neonDatabase) common.push("--neon-database", neonDatabase);
  if (neonRole) common.push("--neon-role", neonRole);

  run(
    "npx",
    [
      "tsx",
      "scripts/deploy/restore.ts",
      "--from-branch",
      branch,
      ...common,
      ...(execute ? [] : ["--dry-run"]),
    ],
    childEnv,
  );

  if (!scratch) {
    console.log("[drill] dump half skipped: pass --scratch-url or set RESTORE_SCRATCH_URL");
    return;
  }

  const dumpPath = path.join(os.tmpdir(), `iss159-${Date.now()}.dump`);
  if (execute) {
    const branchUrl = await resolveBranchUrl(branch, childEnv, fetch, {
      databaseName: neonDatabase,
      roleName: neonRole,
      pooled: false,
    });
    execFileSync(
      "pg_dump",
      ["--format=custom", "--no-owner", "--no-privileges", "--file", dumpPath],
      { stdio: "inherit", env: { ...process.env, ...pgEnvironment(branchUrl) } },
    );
  }

  const dumpArgs = ["--from-dump", dumpPath, "--expected-migrations", expected, "--tag", "dump"];
  if (baseline) dumpArgs.push("--baseline", baseline);
  if (ready) dumpArgs.push("--ready-url", ready);
  run("npx", ["tsx", "scripts/deploy/restore.ts", ...dumpArgs, ...(execute ? [] : ["--dry-run"])], {
    ...childEnv,
    RESTORE_TARGET_URL: scratch,
  });

  if (execute && fs.existsSync(dumpPath)) fs.rmSync(dumpPath);
}

function rollback(argv: string[], envFile: string): void {
  const values = loadEnvFile(envFile);
  const childEnv = mapProductionEnv(values);
  const args = [
    "--tag",
    required(argv, "--tag"),
    "--previous",
    required(argv, "--previous"),
    "--previous-deployment-id",
    required(argv, "--previous-deployment-id"),
    "--preview-deployment-id",
    required(argv, "--preview-deployment-id"),
    "--preview-url",
    required(argv, "--preview-url"),
  ];
  if (argv.includes("--execute")) args.push("--execute");
  console.log(`[drill] ${envFile}: loaded ${Object.keys(values).length} keys (values not printed)`);
  run("npx", ["tsx", "scripts/deploy/rollback-drill.ts", ...args], childEnv);
}

function n1(argv: string[]): void {
  run(
    "npx",
    [
      "tsx",
      "scripts/deploy/n1-check.ts",
      "--current",
      required(argv, "--current"),
      "--previous",
      required(argv, "--previous"),
    ],
    process.env,
  );
}

function usage(): string {
  return [
    "Usage:",
    "  drill.ts restore --branch <id> --expected-migrations <n> [--scratch-url <url>] [--baseline <file>] [--ready-url <url>] [--execute]",
    "  drill.ts rollback --tag <tag> --previous <tag> --previous-deployment-id <id> --preview-deployment-id <id> --preview-url <url> [--execute]",
    "  drill.ts n1 --current <tag> --previous <tag>",
    "",
    "Options:",
    "  --env <file>   env file (default .env.production); values are never printed",
    "  --execute      perform writes; restore and rollback default to dry-run",
  ].join("\n");
}

async function main(): Promise<void> {
  const [command, ...argv] = process.argv.slice(2);
  const envFile = argValue(argv, "--env") ?? DEFAULT_ENV;
  if (command === "restore") {
    await restore(argv, envFile);
  } else if (command === "rollback") {
    rollback(argv, envFile);
  } else if (command === "n1") {
    n1(argv);
  } else {
    console.error(usage());
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(
      "[drill] error:",
      redactSecrets(error instanceof Error ? error.message : String(error)),
    );
    process.exit(1);
  });
}
