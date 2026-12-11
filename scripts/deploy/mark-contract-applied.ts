#!/usr/bin/env npx tsx
/** Mark a contract migration applied only after the workflow's DB checks pass. */
import { readState, updateState } from "./state";

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function main(): void {
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG;
  const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA ?? "unknown";
  if (!tag) throw new Error("--tag is required");

  const state = readState(tag);
  if (!state) throw new Error(`No release state exists for ${tag}`);
  const plan = state.migrationPlan as { contract?: string[] } | undefined;
  if (!plan?.contract?.length) {
    throw new Error("Release state contains no pending contract migrations to mark applied");
  }

  updateState(tag, sha, { contractMigrationStatus: "applied" });
  console.log(
    `[release:contract] marked ${plan.contract.join(", ")} applied after database verification`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (error) {
    console.error(
      "[release:contract] status update failed:",
      error instanceof Error ? error.message : error,
    );
    process.exit(1);
  }
}
