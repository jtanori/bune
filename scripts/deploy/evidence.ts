#!/usr/bin/env npx tsx
/**
 * Release evidence writer (ISS-128 §K). Reads the stage state and writes the
 * JSON + Markdown record; the workflow uploads both and attaches the summary.
 */
import fs from "node:fs";
import path from "node:path";
import { readState } from "./state";

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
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
    `- **Deployment**: ${state.deployment ? `${state.deployment.id} ${state.deployment.url}` : "not recorded"}`,
    `- **Previous deployment**: ${state.deployment?.previousId ?? "none"}`,
    `- **Smoke**: ${state.smoke ? (state.smoke.passed ? "passed" : "failed") : "not run"}`,
    `- **Rollback**: ${state.rollback ? `${state.rollback.status} ${state.rollback.target ?? ""}` : "none"}`,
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

main();
