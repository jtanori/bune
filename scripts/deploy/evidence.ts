#!/usr/bin/env npx tsx
/**
 * Release evidence writer (ISS-128 §K). Reads the stage state and writes the
 * JSON + Markdown record; the workflow uploads both and attaches the summary.
 */
import fs from "node:fs";
import path from "node:path";
import { readState, type ReleaseState } from "./state";

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

export function summarizeSmoke(smoke: ReleaseState["smoke"] | undefined): string {
  if (!smoke) return "not run";
  const deploymentId =
    smoke.requestedDeploymentId ?? smoke.testedDeploymentId ?? "unknown deployment";
  const sha = smoke.requestedSha ?? smoke.testedSha ?? "SHA unknown";
  if (smoke.verificationFailed && smoke.probesRun === false) {
    return `not run: target verification failed for requested ${deploymentId} (${sha}) at ${smoke.baseUrl ?? "URL unknown"}`;
  }
  if (smoke.verificationFailed && smoke.probesRun === undefined) {
    return `target verification failed; probe execution status not recorded for requested ${deploymentId} (${sha}) at ${smoke.baseUrl ?? "URL unknown"}`;
  }
  if (smoke.verificationFailed) {
    return `probes ran; target verification failed for requested ${deploymentId} (${sha}) at ${smoke.baseUrl ?? "URL unknown"}`;
  }
  return `${smoke.passed ? "passed" : "failed"} against ${smoke.testedDeploymentId ?? "unverified deployment"} (${smoke.testedSha ?? "SHA unknown"}) at ${smoke.baseUrl ?? "URL unknown"}; allowed hosts ${smoke.allowedHosts?.join(", ") ?? "not recorded"}`;
}

function main(): void {
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG;
  if (!tag) {
    console.error("[release:evidence] --tag is required");
    process.exit(1);
  }

  const state = readState(tag);
  if (!state) {
    console.error(`[release:evidence] no state for ${tag}`);
    process.exit(1);
  }

  const dir = path.join(process.cwd(), "reports", "releases");
  fs.mkdirSync(dir, { recursive: true });
  const jsonPath = path.join(dir, `${tag}.json`);
  const mdPath = path.join(dir, `${tag}.md`);

  fs.writeFileSync(jsonPath, `${JSON.stringify(state, null, 2)}\n`, "utf8");

  const checks = state.smoke?.checks ?? [];
  const smokeSummary = summarizeSmoke(state.smoke);
  const lines = [
    `# Release ${state.tag}`,
    "",
    `- **SHA**: ${state.sha}`,
    `- **Actor**: ${state.actor ?? "unknown"}`,
    `- **Started**: ${state.startedAt}`,
    `- **Updated**: ${state.updatedAt}`,
    `- **CI run**: ${state.ciRunUrl ?? "not recorded"}`,
    `- **Migration plan**: ${state.migrationPlan ? JSON.stringify(state.migrationPlan) : "not recorded"}`,
    `- **Journal hash**: ${state.journalHash ?? "not recorded"}`,
    `- **Applied count**: ${state.appliedCount ?? "not recorded"}`,
    `- **Contract migration status**: ${state.contractMigrationStatus ?? "not recorded"}${state.applicationFirstContract ? " (application-first mode)" : ""}`,
    `- **Backup**: ${state.backup ? `${state.backup.method} ${state.backup.id}` : "not recorded"}`,
    `- **Deployment**: ${state.deployment ? `${state.deployment.id ?? "unknown"} ${state.deployment.url ?? ""}` : "not recorded"}`,
    `- **Deployment state**: ${state.deployment?.status ?? "not recorded"}`,
    `- **Previous active production target**: ${state.deployment?.previousId ?? "none"}`,
    `- **Previous rollback target verified**: ${state.deployment?.previousVerified ? "yes" : "no"}${state.deployment?.previousAliases ? `; aliases ${state.deployment.previousAliases.join(", ")}` : ""}`,
    `- **Production settings**: autoAssignCustomDomains=${state.deployment?.projectSettings?.autoAssignCustomDomains ?? "unknown"}; createDeployments=${state.deployment?.projectSettings?.createDeployments ?? "unknown"}`,
    `- **Reconciliation**: ${
      state.deployment?.reconciliation
        ? `${state.deployment.reconciliation.status}${state.deployment.reconciliation.detail ? `; ${state.deployment.reconciliation.detail}` : ""}`
        : "none"
    }`,
    `- **Verified production target**: ${state.deployment?.activeTargetId ?? "not verified"}`,
    `- **Verified production aliases**: ${state.deployment?.verifiedAliases?.join(", ") ?? "not verified"}`,
    `- **Expected production hosts**: ${state.deployment?.expectedHosts?.join(", ") ?? "not recorded"}`,
    `- **autoAssignCustomDomains**: ${state.deployment?.autoAssignCustomDomainsBefore ?? "unknown"} -> ${state.deployment?.autoAssignCustomDomainsAfter ?? "unknown"}`,
    `- **Smoke**: ${smokeSummary}`,
    `- **Rollback**: ${state.rollback ? `${state.rollback.status} ${state.rollback.target ?? ""} (${state.rollback.testedSha ?? "SHA unknown"})${state.rollback.verifiedAliases ? `; aliases ${state.rollback.verifiedAliases.join(", ")}` : ""}` : "none"}`,
    `- **N-1**: ${
      state.n1
        ? state.n1.mode === "contract"
          ? `${state.n1.previous} -> ${state.n1.current}: contract check ${state.n1.compatible ? "passed" : "FAILED"} (not old-code N-1 compatibility)`
          : `${state.n1.previous} -> ${state.n1.current}: ${state.n1.compatible ? "compatible" : "INCOMPATIBLE"}`
        : "not recorded"
    }`,
    "",
    "## Smoke checks",
    "",
    "| Check | Result | Detail |",
    "| --- | --- | --- |",
    ...checks.map((entry) => `| ${entry.name} | ${entry.ok ? "PASS" : "FAIL"} | ${entry.detail} |`),
    "",
  ];

  fs.writeFileSync(mdPath, `${lines.join("\n")}\n`, "utf8");
  console.log(`[release:evidence] wrote ${jsonPath} and ${mdPath}`);

  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    fs.appendFileSync(summaryPath, `${lines.join("\n")}\n`, "utf8");
  }
  if (process.env.GITHUB_OUTPUT && state.deployment?.url) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `deployment_url=${state.deployment.url}\n`,
      "utf8",
    );
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
