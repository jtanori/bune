#!/usr/bin/env npx tsx
/**
 * Exact-SHA CI assertion (ISS-128 §A.3).
 *
 * Requires at least one completed/success check-run for every required job on
 * the promoted SHA. Missing, queued, skipped, neutral, or failed checks fail.
 */
import fs from "node:fs";
import path from "node:path";
import { releaseDir, updateState } from "./state";

export const REQUIRED_CHECKS = [
  "Full System Verification (Static, Unit, Integration, Build)",
  "Schema drift",
  "Migration phase",
  "Migration rehearsal",
] as const;

export interface CheckRun {
  name: string;
  status: string;
  conclusion: string | null;
  html_url?: string;
  details_url?: string;
}

export interface CheckFailure {
  name: string;
  state: string;
}

export interface CheckEvaluation {
  ok: boolean;
  failures: CheckFailure[];
  ciRunUrl?: string;
}

export function evaluateRequiredChecks(
  runs: CheckRun[],
  required: readonly string[] = REQUIRED_CHECKS,
): CheckEvaluation {
  const failures: CheckFailure[] = [];
  let ciRunUrl: string | undefined;

  for (const name of required) {
    const matches = runs.filter((run) => run.name === name);
    const success = matches.find(
      (run) => run.status === "completed" && run.conclusion === "success",
    );
    if (success) {
      ciRunUrl ??= success.details_url ?? success.html_url;
      continue;
    }

    if (matches.length === 0) {
      failures.push({ name, state: "missing" });
      continue;
    }
    const pending = matches.find((run) => run.status !== "completed");
    if (pending) {
      failures.push({ name, state: pending.status });
      continue;
    }
    failures.push({
      name,
      state: matches.map((run) => run.conclusion ?? "unknown").join("|"),
    });
  }

  return { ok: failures.length === 0, failures, ciRunUrl };
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function github<T>(pathname: string, token: string): Promise<T> {
  const response = await fetch(`https://api.github.com${pathname}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "commerce-starter-release",
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub API ${pathname} failed (${response.status})`);
  }
  return (await response.json()) as T;
}

async function main(): Promise<void> {
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG ?? process.env.GITHUB_REF_NAME;
  const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA;
  const prerelease = process.argv.includes("--prerelease");
  const dryRun = process.argv.includes("--dry-run");

  if (!tag || !sha) {
    console.error("[release:ci] --tag and --sha (or RELEASE_TAG/RELEASE_SHA) are required");
    process.exit(1);
  }
  if (prerelease) {
    console.error("[release:ci] refusing to promote a pre-release");
    process.exit(1);
  }

  if (dryRun) {
    console.log(`[release:ci] dry-run: would require ${REQUIRED_CHECKS.length} checks for ${sha}`);
    for (const check of REQUIRED_CHECKS) console.log(`  - ${check}`);
    return;
  }

  const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo) {
    console.error("[release:ci] GH_TOKEN/GITHUB_TOKEN and GITHUB_REPOSITORY are required");
    process.exit(1);
  }

  const compare = await github<{ merge_base_commit: { sha: string } }>(
    `/repos/${repo}/compare/${sha}...main`,
    token,
  );
  if (compare.merge_base_commit.sha !== sha) {
    console.error(`[release:ci] ${sha} is not reachable from main`);
    process.exit(1);
  }

  const payload = await github<{ check_runs: CheckRun[] }>(
    `/repos/${repo}/commits/${sha}/check-runs?per_page=100`,
    token,
  );
  const evaluation = evaluateRequiredChecks(payload.check_runs);

  fs.mkdirSync(releaseDir(tag), { recursive: true });
  fs.writeFileSync(
    path.join(releaseDir(tag), "ci.json"),
    `${JSON.stringify({ sha, checks: payload.check_runs, evaluation }, null, 2)}\n`,
    "utf8",
  );
  updateState(tag, sha, { ciRunUrl: evaluation.ciRunUrl });

  if (!evaluation.ok) {
    console.error("[release:ci] required checks are not green:");
    for (const failure of evaluation.failures) {
      console.error(`  - ${failure.name}: ${failure.state}`);
    }
    process.exit(1);
  }

  console.log(`[release:ci] all ${REQUIRED_CHECKS.length} required checks are green`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[release:ci] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
