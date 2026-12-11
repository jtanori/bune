#!/usr/bin/env npx tsx
/** Mark the irreversible contract window started before invoking db:migrate. */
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
    throw new Error("Release state contains no pending contract migrations");
  }
  if (state.contractMigrationStatus === "applied") {
    throw new Error("Contract migrations are already marked applied for this release");
  }

  updateState(tag, sha, { contractMigrationStatus: "applying" });
  console.log(`[release:contract] marked migration window started: ${plan.contract.join(", ")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (error) {
    console.error(
      "[release:contract] cannot start migration:",
      error instanceof Error ? error.message : error,
    );
    process.exit(1);
  }
}
