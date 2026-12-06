#!/usr/bin/env npx tsx
/**
 * Rollback rehearsal harness (ISS-159 / GLOBAL-AUDIT G-R01/G-R02).
 *
 * Rehearses the rollback path without promoting production:
 *   1. validate the rollback decision for the current release state (dry-run)
 *   2. run the post-rollback smoke suite against an explicit preview URL
 *   3. write reports/drills/rollback-<date>.md
 *
 * The preview deployment and the "previous" tag are operator inputs. This
 * script refuses a preview URL that resolves to the configured production
 * origin unless --force is passed, and it never merges or pushes.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface DrillArgs {
  tag: string;
  previous: string;
  previewUrl: string;
  sha: string;
  target: string;
  dryRun: boolean;
  force: boolean;
}

export interface DrillStep {
  name: string;
  command: string;
  args: string[];
}

export interface DrillResult {
  name: string;
  ok: boolean;
  detail: string;
}

function argValue(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

export function parseDrillArgs(argv: string[]): DrillArgs {
  const tag = argValue(argv, "--tag");
  const previous = argValue(argv, "--previous");
  const previewUrl = argValue(argv, "--preview-url");
  if (!tag || !previous || !previewUrl) {
    throw new Error("--tag, --previous and --preview-url are required");
  }
  return {
    tag,
    previous,
    previewUrl,
    sha: argValue(argv, "--sha") ?? "unknown",
    target: argValue(argv, "--target") ?? "previous",
    dryRun: !argv.includes("--execute"),
    force: argv.includes("--force"),
  };
}

function normalizeOrigin(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch {
    return "";
  }
}

/** A rehearsal must never point at the production storefront. */
export function isProductionPreview(
  previewUrl: string,
  productionUrls: Array<string | undefined>,
): boolean {
  const preview = normalizeOrigin(previewUrl);
  if (!preview) return true;
  return productionUrls
    .filter((url): url is string => Boolean(url))
    .some((url) => normalizeOrigin(url) === preview);
}

export function buildDrillSteps(args: DrillArgs): DrillStep[] {
  return [
    {
      name: "rollback-dry-run",
      command: "npx",
      args: [
        "tsx",
        "scripts/deploy/rollback.ts",
        "--tag",
        args.tag,
        "--sha",
        args.sha,
        "--target",
        args.target,
        "--dry-run",
      ],
    },
    {
      name: "smoke-preview",
      command: "npx",
      args: [
        "tsx",
        "scripts/deploy/smoke.ts",
        "--tag",
        args.tag,
        "--sha",
        args.sha,
        "--base-url",
        args.previewUrl,
      ],
    },
  ];
}

export function renderDrillReport(input: {
  args: DrillArgs;
  startedAt: string;
  results: DrillResult[];
}): string {
  const passed = input.results.every((result) => result.ok);
  return [
    `# Rollback drill — ${input.startedAt.slice(0, 10)}`,
    "",
    `- **Current tag**: ${input.args.tag}`,
    `- **Previous tag**: ${input.args.previous}`,
    `- **Preview URL**: ${input.args.previewUrl}`,
    `- **SHA**: ${input.args.sha}`,
    `- **Started**: ${input.startedAt}`,
    `- **Mode**: ${input.args.dryRun ? "plan only (default)" : "execute"}`,
    `- **Result**: ${passed ? "PASS" : "FAIL"}`,
    "",
    "## Steps",
    "",
    "| Step | Result | Detail |",
    "| --- | --- | --- |",
    ...input.results.map(
      (result) => `| ${result.name} | ${result.ok ? "PASS" : "FAIL"} | ${result.detail} |`,
    ),
    "",
    "The live drill still requires an operator-created preview deployment and a recorded",
    "previous tag. This report is evidence of the rehearsal, not a production promotion.",
    "",
  ].join("\n");
}

function git(args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function tagExists(tag: string): boolean {
  try {
    git(["rev-parse", "--verify", `refs/tags/${tag}`]);
    return true;
  } catch {
    return false;
  }
}

function runStep(step: DrillStep): DrillResult {
  try {
    const output = execFileSync(step.command, step.args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, DRILL: "1" },
    });
    const tail = output.trim().split("\n").slice(-1)[0] ?? "ok";
    return { name: step.name, ok: true, detail: tail.slice(0, 160) };
  } catch (error) {
    const detail =
      error && typeof error === "object" && "stderr" in error
        ? String((error as { stderr?: unknown }).stderr ?? "")
            .trim()
            .split("\n")
            .slice(-1)[0]
        : "command failed";
    return { name: step.name, ok: false, detail: (detail ?? "command failed").slice(0, 160) };
  }
}

function writeReport(args: DrillArgs, startedAt: string, results: DrillResult[]): string {
  const dir = path.join(process.cwd(), "reports", "drills");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `rollback-${startedAt.slice(0, 10)}.md`);
  fs.writeFileSync(file, renderDrillReport({ args, startedAt, results }), "utf8");
  return file;
}

function main(): void {
  const args = parseDrillArgs(process.argv.slice(2));
  const startedAt = new Date().toISOString();

  if (!tagExists(args.tag)) throw new Error(`tag ${args.tag} does not exist`);
  if (!tagExists(args.previous)) throw new Error(`tag ${args.previous} does not exist`);
  if (
    !args.dryRun &&
    !args.force &&
    isProductionPreview(args.previewUrl, [
      process.env.PROD_APP_URL,
      process.env.APP_URL,
      process.env.NEXT_PUBLIC_APP_URL,
    ])
  ) {
    throw new Error("preview URL resolves to production; pass --force only for an approved drill");
  }

  const steps = buildDrillSteps(args);
  const results: DrillResult[] = [];
  if (args.dryRun) {
    results.push(
      ...steps.map((step) => ({
        name: step.name,
        ok: true,
        detail: `planned: ${step.command} ${step.args.join(" ")}`,
      })),
    );
  } else {
    for (const step of steps) results.push(runStep(step));
  }

  const file = writeReport(args, startedAt, results);
  for (const result of results) {
    console.log(`[rollback-drill] ${result.ok ? "PASS" : "FAIL"} ${result.name}: ${result.detail}`);
  }
  console.log(`[rollback-drill] wrote ${file}`);
  if (results.some((result) => !result.ok)) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (error) {
    console.error("[rollback-drill] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
