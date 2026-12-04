#!/usr/bin/env npx tsx
/**
 * Rollback guard and execution (ISS-128 §H).
 *
 * Auto rollback is limited to schema-compatible smoke failures. Contract
 * releases and database outages are refused; those recover from the backup.
 */
import { canAutoRollback, canManualRollback } from "./rollback-policy";
import { readState, updateState } from "./state";
import { buildRollbackRequest } from "./vercel";

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG;
  const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA ?? "unknown";
  const auto = process.argv.includes("--auto");
  const dryRun = process.argv.includes("--dry-run");
  const targetArg = argValue("--target") ?? "previous";

  if (!tag) {
    console.error("[release:rollback] --tag is required");
    process.exit(1);
  }

  const state = readState(tag);
  if (!state) {
    console.error(`[release:rollback] no state for ${tag}`);
    process.exit(1);
  }

  const smokeChecks = state.smoke?.checks ?? [];
  const checkOk = (name: string): boolean =>
    smokeChecks.find((entry) => entry.name === name)?.ok ?? true;
  const context = {
    contractApplied:
      process.env.CONTRACT_APPLIED === "true" ||
      Boolean((state.migrationPlan as { contract?: string[] } | undefined)?.contract?.length),
    migrationFailed: process.env.MIGRATION_FAILED === "true",
    healthOk:
      process.env.HEALTH_OK === undefined ? checkOk("health") : process.env.HEALTH_OK === "true",
    readyOk:
      process.env.READY_OK === undefined ? checkOk("ready") : process.env.READY_OK === "true",
    smokeFailed: state.smoke ? !state.smoke.passed : false,
  };

  const decision = auto ? canAutoRollback(context) : canManualRollback(context);
  if (!decision.allowed) {
    updateState(tag, sha, {
      rollback: { attempted: false, status: "blocked", reason: decision.reason },
    });
    console.error(`[release:rollback] blocked: ${decision.reason}`);
    process.exit(1);
  }

  const targetId = targetArg === "previous" ? state.deployment?.previousId : targetArg;
  if (!targetId) {
    updateState(tag, sha, {
      rollback: { attempted: false, status: "blocked", reason: "no previous deployment" },
    });
    console.error("[release:rollback] no previous READY deployment recorded");
    process.exit(1);
  }

  if (dryRun) {
    console.log(`[release:rollback] dry-run: would promote ${targetId}`);
    return;
  }

  const token = process.env.VERCEL_TOKEN;
  const projectId = process.env.VERCEL_PROJECT_ID;
  const teamId = process.env.VERCEL_ORG_ID ?? "";
  if (!token || !projectId) {
    console.error("[release:rollback] VERCEL_TOKEN and VERCEL_PROJECT_ID are required");
    process.exit(1);
  }

  const request = buildRollbackRequest(projectId, targetId, teamId);
  const response = await fetch(request.url, {
    method: request.method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!response.ok) {
    updateState(tag, sha, {
      rollback: { attempted: true, status: "failed", target: targetId },
    });
    console.error(`[release:rollback] Vercel rollback failed (${response.status})`);
    process.exit(1);
  }

  updateState(tag, sha, {
    rollback: { attempted: true, status: "promoted", target: targetId },
  });
  console.log(`[release:rollback] promoted ${targetId}; run smoke again`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[release:rollback] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
