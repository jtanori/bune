#!/usr/bin/env npx tsx
/**
 * Preflight the Vercel project settings the release/rollback state machine
 * depends on. Read-only; no deployment or setting mutation.
 */
import { evaluateProductionSettings } from "./production-settings";
import { createVercelApiClient } from "./vercel";

async function main(): Promise<void> {
  const token = process.env.VERCEL_TOKEN;
  const projectId = process.env.VERCEL_PROJECT_ID;
  const teamId = process.env.VERCEL_ORG_ID ?? "";
  if (!token || !projectId) {
    console.error("[release:settings] VERCEL_TOKEN and VERCEL_PROJECT_ID are required");
    process.exit(1);
  }

  const project = await createVercelApiClient(projectId, teamId, token).getProject();
  if (project.id !== projectId) {
    console.error(
      `[release:settings] Vercel returned project ${project.id}, expected ${projectId}`,
    );
    process.exit(1);
  }

  const evaluation = evaluateProductionSettings(project);
  console.log(
    `[release:settings] autoAssignCustomDomains=${String(
      evaluation.autoAssignCustomDomains,
    )} createDeployments=${evaluation.createDeployments ?? "unknown"}`,
  );
  if (!evaluation.ok) {
    for (const failure of evaluation.failures) {
      console.error(`[release:settings] FAIL: ${failure}`);
    }
    process.exit(1);
  }
  console.log("[release:settings] passed");
}

main().catch((error) => {
  console.error(
    "[release:settings] error:",
    error instanceof Error ? error.message : String(error),
  );
  process.exit(1);
});
