#!/usr/bin/env npx tsx
/**
 * Rollback rehearsal harness (ISS-159 / GLOBAL-AUDIT G-R01/G-R02).
 *
 * Rehearses the rollback path without promoting production:
 *   1. bind the previous tag to an explicit previous deployment ID
 *   2. verify the preview is actually running the previous tag's commit
 *   3. validate the rollback decision (dry-run) and smoke the preview
 *   4. write reports/drills/rollback-<date>.md
 *
 * The preview deployment and the previous deployment ID are operator inputs.
 * Smoke state is isolated under reports/drills/state so a rehearsal can never
 * overwrite the real release's smoke evidence.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface DrillArgs {
  tag: string;
  previous: string;
  previousDeploymentId: string;
  previewDeploymentId: string;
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
  env?: Record<string, string>;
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
  const previousDeploymentId = argValue(argv, "--previous-deployment-id");
  const previewDeploymentId = argValue(argv, "--preview-deployment-id");
  const previewUrl = argValue(argv, "--preview-url");
  if (!tag || !previous || !previousDeploymentId || !previewDeploymentId || !previewUrl) {
    throw new Error(
      "--tag, --previous, --previous-deployment-id, --preview-deployment-id and --preview-url are required",
    );
  }
  return {
    tag,
    previous,
    previousDeploymentId,
    previewDeploymentId,
    previewUrl,
    sha: argValue(argv, "--sha") ?? "unknown",
    target: previousDeploymentId,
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

/** Drill smoke state must never land in reports/releases/<real tag>. */
export function drillStateDir(root: string = process.cwd()): string {
  return path.join(root, "reports", "drills", "state");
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
        args.previousDeploymentId,
        "--dry-run",
      ],
      env: { RELEASE_STATE_DIR: drillStateDir() },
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
        "--preview",
      ],
      env: { RELEASE_STATE_DIR: drillStateDir() },
    },
  ];
}

export function renderDrillReport(input: {
  args: DrillArgs;
  previousSha: string;
  startedAt: string;
  results: DrillResult[];
}): string {
  const passed = input.results.length > 0 && input.results.every((result) => result.ok);
  const result = input.args.dryRun ? (passed ? "PLAN" : "FAIL") : passed ? "PASS" : "FAIL";
  return [
    `# Rollback drill — ${input.startedAt.slice(0, 10)}`,
    "",
    `- **Current tag**: ${input.args.tag}`,
    `- **Previous tag**: ${input.args.previous}`,
    `- **Previous deployment**: ${input.args.previousDeploymentId}`,
    `- **Preview deployment**: ${input.args.previewDeploymentId}`,
    `- **Previous SHA**: ${input.previousSha}`,
    `- **Preview URL**: ${input.args.previewUrl}`,
    `- **SHA**: ${input.args.sha}`,
    `- **Started**: ${input.startedAt}`,
    `- **Mode**: ${input.args.dryRun ? "plan only (default)" : "execute"}`,
    `- **Result**: ${result}`,
    "",
    "## Steps",
    "",
    "| Step | Result | Detail |",
    "| --- | --- | --- |",
    ...input.results.map(
      (result) => `| ${result.name} | ${result.ok ? "PASS" : "FAIL"} | ${result.detail} |`,
    ),
    "",
    "The live drill still requires an operator-created preview deployment of the",
    "previous tag. This report is evidence of the rehearsal, not a production",
    "promotion. Drill smoke state is isolated under reports/drills/state.",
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

export function resolveTagSha(tag: string): string {
  return git(["rev-parse", "--verify", `refs/tags/${tag}^{commit}`]);
}

export interface DeploymentMetadata {
  sha: string | null;
  url: string;
  aliases: string[];
}

/** Vercel deployment metadata is the authoritative revision and URL for a
 * preview, including deployments built before this tool existed. */
export async function fetchDeployment(
  deploymentId: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<DeploymentMetadata | null> {
  const token = env.VERCEL_TOKEN;
  if (!token) return null;
  const teamId = env.VERCEL_ORG_ID;
  const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  try {
    const response = await fetchImpl(
      `https://api.vercel.com/v13/deployments/${encodeURIComponent(deploymentId)}${query}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as {
      url?: unknown;
      alias?: unknown;
      meta?: { githubCommitSha?: unknown; gitCommitSha?: unknown };
    };
    const sha = body.meta?.githubCommitSha ?? body.meta?.gitCommitSha;
    return {
      sha: typeof sha === "string" && sha.trim() ? sha.trim() : null,
      url: typeof body.url === "string" ? body.url : "",
      aliases: Array.isArray(body.alias)
        ? body.alias.filter((value): value is string => typeof value === "string")
        : [],
    };
  } catch {
    return null;
  }
}

/** The supplied smoke URL must belong to the verified preview deployment. */
export function deploymentMatchesUrl(
  deployment: DeploymentMetadata,
  requestedUrl: string,
): boolean {
  const requested = normalizeOrigin(requestedUrl);
  if (!requested) return false;
  const candidates = [deployment.url, ...deployment.aliases]
    .filter(Boolean)
    .map((value) => normalizeOrigin(value.startsWith("http") ? value : `https://${value}`));
  return candidates.includes(requested);
}

function runStep(step: DrillStep): DrillResult {
  try {
    const output = execFileSync(step.command, step.args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, DRILL: "1", ...step.env },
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

function writeReport(
  args: DrillArgs,
  previousSha: string,
  startedAt: string,
  results: DrillResult[],
): string {
  const dir = path.join(process.cwd(), "reports", "drills");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `rollback-${startedAt.slice(0, 10)}.md`);
  fs.writeFileSync(file, renderDrillReport({ args, previousSha, startedAt, results }), "utf8");
  return file;
}

/** Copy the real release state into the drill root so child scripts can read it
 * and any rollback/smoke writes stay under reports/drills/state. */
function prepareDrillState(tag: string): void {
  const source = path.join(process.cwd(), "reports", "releases", tag, "state.json");
  if (!fs.existsSync(source)) {
    throw new Error(`release state for ${tag} is missing; run the release before the drill`);
  }
  const target = path.join(drillStateDir(), tag);
  fs.mkdirSync(target, { recursive: true });
  fs.copyFileSync(source, path.join(target, "state.json"));
}

async function main(): Promise<void> {
  const args = parseDrillArgs(process.argv.slice(2));
  const startedAt = new Date().toISOString();

  if (!tagExists(args.tag)) throw new Error(`tag ${args.tag} does not exist`);
  if (!tagExists(args.previous)) throw new Error(`tag ${args.previous} does not exist`);
  const previousSha = resolveTagSha(args.previous);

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

  const results: DrillResult[] = [];
  if (args.dryRun) {
    results.push(
      {
        name: "rollback-target-revision",
        ok: true,
        detail: `planned: verify ${args.previousDeploymentId} runs ${previousSha}`,
      },
      {
        name: "preview-revision",
        ok: true,
        detail: `planned: verify ${args.previewDeploymentId} runs ${previousSha} and owns ${args.previewUrl}`,
      },
    );
  } else {
    if (!process.env.VERCEL_TOKEN) {
      throw new Error("VERCEL_TOKEN is required to verify the drill deployments");
    }
    const [rollbackTarget, preview] = await Promise.all([
      fetchDeployment(args.previousDeploymentId),
      fetchDeployment(args.previewDeploymentId),
    ]);
    results.push({
      name: "rollback-target-revision",
      ok: rollbackTarget?.sha === previousSha,
      detail: rollbackTarget
        ? `${rollbackTarget.sha ?? "no SHA"} (deployment ${args.previousDeploymentId}, expected ${previousSha.slice(0, 12)})`
        : `deployment ${args.previousDeploymentId} metadata unavailable`,
    });
    const previewUrlMatches = preview ? deploymentMatchesUrl(preview, args.previewUrl) : false;
    results.push({
      name: "preview-revision",
      ok: preview?.sha === previousSha && previewUrlMatches,
      detail: preview
        ? `${preview.sha ?? "no SHA"} (deployment ${args.previewDeploymentId}, url ${preview.url}, url-match ${previewUrlMatches})`
        : `deployment ${args.previewDeploymentId} metadata unavailable`,
    });
    if (results.some((result) => !result.ok)) {
      const file = writeReport(args, previousSha, startedAt, results);
      for (const result of results) {
        console.error(
          `[rollback-drill] ${result.ok ? "PASS" : "FAIL"} ${result.name}: ${result.detail}`,
        );
      }
      console.error(`[rollback-drill] wrote ${file}; refusing to smoke unverified deployments`);
      process.exitCode = 1;
      return;
    }
  }

  if (!args.dryRun) prepareDrillState(args.tag);

  const steps = buildDrillSteps(args);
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

  const file = writeReport(args, previousSha, startedAt, results);
  for (const result of results) {
    console.log(`[rollback-drill] ${result.ok ? "PASS" : "FAIL"} ${result.name}: ${result.detail}`);
  }
  console.log(`[rollback-drill] wrote ${file}`);
  if (results.some((result) => !result.ok)) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[rollback-drill] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
