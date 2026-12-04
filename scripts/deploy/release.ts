#!/usr/bin/env npx tsx
/**
 * Release dry-run: preflight only (no backup, migration, or deploy).
 *
 *   npx tsx scripts/deploy/release.ts --tag v0.1.0 --dry-run
 */
import { spawnSync } from "node:child_process";

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const tag = argValue("--tag") ?? "dry-run";
const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA ?? "dry-run";

const result = spawnSync(
  "npx",
  ["tsx", "scripts/deploy/preflight.ts", "--dry-run", "--tag", tag, "--sha", sha],
  { stdio: "inherit", env: process.env },
);

process.exit(result.status ?? 1);
