#!/usr/bin/env npx tsx
/**
 * Launch the protected, sequential booking 0021 release + contract cutover.
 *
 * This script never changes Vercel settings or connects to the production DB.
 * GitHub Actions performs the ordered release/migration; an operator still
 * approves the protected production jobs and maintenance-mode transitions.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { isIP } from "node:net";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

interface WorkflowRun {
  databaseId: number;
  displayTitle: string;
  event: string;
  status: string;
  createdAt: string;
  url: string;
}

interface WorkflowJob {
  name: string;
  status: string;
  conclusion: string | null;
}

interface WorkflowRunDetails {
  status: string;
  conclusion: string | null;
  jobs: WorkflowJob[];
  url: string;
}

export interface CutoverArgs {
  tag: string;
  previousTag: string;
  baseUrl: string;
  execute: boolean;
}

export function validateCutoverArgs(args: CutoverArgs): string[] {
  const errors: string[] = [];
  if (!/^v[^\s/]+$/.test(args.tag)) errors.push("--tag must be a v* release tag");
  if (!/^v[^\s/]+$/.test(args.previousTag)) {
    errors.push("--previous-tag must be a v* release tag");
  }
  if (args.tag === args.previousTag) errors.push("--tag and --previous-tag must differ");
  try {
    const url = new URL(args.baseUrl);
    const hostname = url.hostname.toLowerCase();
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.pathname !== "" && url.pathname !== "/") ||
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      isIP(hostname) !== 0
    ) {
      errors.push(
        "--base-url must be a public HTTPS origin without credentials, path, query, or fragment",
      );
    }
  } catch {
    errors.push("--base-url must be a valid public HTTPS URL");
  }
  return errors;
}

function valueAfter(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function requiredValue(name: string): string {
  const value = valueAfter(name);
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function ghJson<T>(args: string[]): T {
  return JSON.parse(
    execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }),
  ) as T;
}

function assertLocalTagOrder(tag: string, previousTag: string): void {
  try {
    execFileSync("git", ["rev-parse", "--verify", `${tag}^{commit}`], { stdio: "ignore" });
    execFileSync("git", ["rev-parse", "--verify", `${previousTag}^{commit}`], { stdio: "ignore" });
    execFileSync("git", ["merge-base", "--is-ancestor", previousTag, tag], { stdio: "ignore" });
  } catch {
    throw new Error("Both tags must exist locally and previous-tag must be an ancestor of tag");
  }
}

function activeProductionRuns(): WorkflowRun[] {
  const runs = ["release.yml", "contract-migration.yml", "rollback.yml"].flatMap((workflow) =>
    ghJson<WorkflowRun[]>([
      "run",
      "list",
      "--workflow",
      workflow,
      "--limit",
      "100",
      "--json",
      "databaseId,displayTitle,event,status,createdAt,url",
    ]),
  );
  return runs.filter((run) => run.status !== "completed");
}

function dispatchRelease(tag: string, previousTag: string): void {
  execFileSync(
    "gh",
    [
      "workflow",
      "run",
      "release.yml",
      "--ref",
      "main",
      "--field",
      `tag=${tag}`,
      "--field",
      `previous_tag=${previousTag}`,
      "--field",
      "application_first_contract=true",
    ],
    { stdio: "inherit" },
  );
}

async function findDispatchedRun(tag: string, after: number): Promise<WorkflowRun> {
  const deadline = Date.now() + 2 * 60_000;
  while (Date.now() < deadline) {
    const runs = ghJson<WorkflowRun[]>([
      "run",
      "list",
      "--workflow",
      "release.yml",
      "--event",
      "workflow_dispatch",
      "--limit",
      "30",
      "--json",
      "databaseId,displayTitle,event,status,createdAt,url",
    ]);
    const match = runs.find(
      (run) =>
        run.event === "workflow_dispatch" &&
        run.displayTitle.includes(tag) &&
        run.displayTitle.includes("booking 0021 app-first") &&
        Date.parse(run.createdAt) >= after - 15_000,
    );
    if (match) return match;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error("The dispatched release run did not appear in GitHub Actions within two minutes");
}

async function waitForApplicationRelease(runId: number): Promise<void> {
  const deadline = Date.now() + 120 * 60_000;
  while (Date.now() < deadline) {
    const run = ghJson<WorkflowRunDetails>([
      "run",
      "view",
      String(runId),
      "--json",
      "status,conclusion,jobs,url",
    ]);
    const release = run.jobs.find((job) => job.name === "Production release");
    if (release?.status === "completed") {
      if (release.conclusion !== "success") {
        throw new Error(
          "The app-first release did not pass; contract migration will not be approved or started",
        );
      }
      const contractJob = run.jobs.find((job) =>
        job.name.includes("Booking 0021 contract cutover"),
      );
      if (!contractJob)
        throw new Error("Release passed but the chained booking 0021 contract job is missing");
      console.log(`[booking-0021] compatible release and smoke passed: ${run.url}`);
      return;
    }
    if (run.status === "completed") {
      throw new Error(
        `Release workflow ended before a successful app-first deployment (${run.conclusion ?? "unknown"})`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  throw new Error("The app-first release did not finish within two hours");
}

async function waitForMaintenanceApproval(): Promise<void> {
  console.log(
    "Now enable MAINTENANCE_MODE=true and redeploy. Wait until the storefront returns 503 while /api/ready remains 200, then approve the queued Booking 0021 contract job in GitHub.",
  );
  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    await terminal.question("Press Enter after the contract job has been approved: ");
  } finally {
    terminal.close();
  }
}

function waitForRun(runId: number): void {
  const result = spawnSync("gh", ["run", "watch", String(runId), "--exit-status"], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`GitHub release/cutover run ${runId} did not complete successfully`);
  }
}

async function waitForStorefrontRestore(baseUrl: string): Promise<void> {
  const origin = new URL(baseUrl).origin;
  const deadline = Date.now() + 15 * 60_000;
  let last = "no response";
  while (Date.now() < deadline) {
    try {
      const [storefront, ready] = await Promise.all([
        fetch(`${origin}/en`, { redirect: "manual", signal: AbortSignal.timeout(15_000) }),
        fetch(`${origin}/api/ready`, { signal: AbortSignal.timeout(15_000) }),
      ]);
      last = `storefront=${storefront.status}, ready=${ready.status}`;
      if (storefront.status === 200 && ready.status === 200) {
        console.log(`[booking-0021] maintenance is off and production is ready (${last})`);
        return;
      }
    } catch {
      last = "network check unavailable";
    }
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  throw new Error(
    `Production did not return to service within 15 minutes (${last}); leave the migration applied and investigate the maintenance deployment`,
  );
}

async function main(): Promise<void> {
  const args: CutoverArgs = {
    tag: requiredValue("--tag"),
    previousTag: requiredValue("--previous-tag"),
    baseUrl: valueAfter("--base-url") ?? process.env.APP_URL ?? "",
    execute: process.argv.includes("--execute"),
  };
  const errors = validateCutoverArgs(args);
  if (errors.length) throw new Error(errors.join("; "));

  assertLocalTagOrder(args.tag, args.previousTag);
  if (!args.execute) {
    console.log("[booking-0021] dry run only; no workflow dispatched");
    console.log(`  release tag:      ${args.tag}`);
    console.log(`  previous tag:     ${args.previousTag}`);
    console.log(`  production origin: ${new URL(args.baseUrl).origin}`);
    console.log(
      "  plan: app-first release -> smoke success -> protected contract migration -> restore storefront",
    );
    console.log("Pass --execute to dispatch the production workflow.");
    return;
  }

  execFileSync("gh", ["auth", "status"], { stdio: "ignore" });
  const active = activeProductionRuns();
  if (active.length) {
    throw new Error(
      `Another production release/cutover is active (${active.map((run) => run.displayTitle).join(", ")}); wait for it to finish`,
    );
  }

  console.log("[booking-0021] dispatching the app-first production release on main");
  console.log(
    "Approve the first protected release job when ready. Do not enable maintenance yet; the launcher will wait for the compatible deployment and smoke test before prompting for the contract window.",
  );
  const dispatchTime = Date.now();
  dispatchRelease(args.tag, args.previousTag);
  const run = await findDispatchedRun(args.tag, dispatchTime);
  console.log(`[booking-0021] following ${run.displayTitle}: ${run.url}`);
  await waitForApplicationRelease(run.databaseId);
  await waitForMaintenanceApproval();
  waitForRun(run.databaseId);

  console.log(
    "[booking-0021] contract workflow succeeded. Disable MAINTENANCE_MODE, redeploy, then press Enter to verify storefront and readiness.",
  );
  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    await terminal.question(
      "Press Enter after maintenance mode is off and the current release is redeployed: ",
    );
  } finally {
    terminal.close();
  }
  await waitForStorefrontRestore(args.baseUrl);
  console.log("[booking-0021] cutover sequence completed successfully");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[booking-0021] stopped safely:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
