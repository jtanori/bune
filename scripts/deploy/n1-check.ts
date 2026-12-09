#!/usr/bin/env npx tsx
/**
 * N-1 migration compatibility check (ISS-159 / ISS-128 §I).
 *
 * The previous release's journal must remain an exact prefix of the current
 * journal, and every migration added since must be expand-only. That is the
 * static half of the N-1 contract: old code may run against the expanded schema
 * until the separate contract migration. The result is recorded in the release
 * state/evidence.
 */
import { execFileSync } from "node:child_process";
import { LEGACY_MIGRATIONS, parseMigrationPhase } from "../check-migration-safety";
import { updateState } from "./state";

export interface JournalEntry {
  idx: number;
  tag: string;
}

export interface N1Result {
  currentTag: string;
  previousTag: string;
  mode: "expand" | "contract";
  compatible: boolean;
  prefix: boolean;
  nonExpand: string[];
  contract: string[];
  added: string[];
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function git(args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

export function readJournalAt(tag: string): JournalEntry[] {
  const content = git(["show", `${tag}:drizzle/meta/_journal.json`]);
  const parsed = JSON.parse(content) as { entries?: JournalEntry[] };
  return parsed.entries ?? [];
}

export function readMigrationAt(tag: string, migrationTag: string): string {
  return git(["show", `${tag}:drizzle/${migrationTag}.sql`]);
}

export function compareJournals(
  currentTag: string,
  previousTag: string,
  current: JournalEntry[],
  previous: JournalEntry[],
  phases: ReadonlyMap<string, "expand" | "contract" | null>,
  mode: "expand" | "contract" = "expand",
): N1Result {
  const prefix = previous.every((entry, index) => current[index]?.tag === entry.tag);
  const added = current.slice(previous.length).map((entry) => entry.tag);
  const nonExpand = added.filter(
    (tag) => !LEGACY_MIGRATIONS.has(tag) && phases.get(tag) !== "expand",
  );
  const contract = nonExpand.filter((tag) => phases.get(tag) === "contract");
  // Ordinary releases may add expand migrations only. A contract release is
  // expected to add contract migrations on top of a compatible prefix; it must
  // not smuggle in any other non-expand change.
  const compatible =
    mode === "contract"
      ? prefix && contract.length > 0 && nonExpand.length === contract.length
      : prefix && nonExpand.length === 0;
  return {
    currentTag,
    previousTag,
    mode,
    compatible,
    prefix,
    nonExpand,
    contract,
    added,
  };
}

export function evaluateN1(
  currentTag: string,
  previousTag: string,
  mode: "expand" | "contract" = "expand",
): N1Result {
  const current = readJournalAt(currentTag);
  const previous = readJournalAt(previousTag);
  const phases = new Map<string, "expand" | "contract" | null>();
  for (const entry of current) {
    phases.set(entry.tag, parseMigrationPhase(readMigrationAt(currentTag, entry.tag)));
  }
  return compareJournals(currentTag, previousTag, current, previous, phases, mode);
}

function main(): void {
  const currentTag = argValue("--current") ?? process.env.RELEASE_TAG;
  const previousTag = argValue("--previous");
  if (!currentTag || !previousTag) {
    console.error("[n1-check] --current and --previous are required");
    process.exit(1);
  }

  const mode = process.argv.includes("--contract") ? "contract" : "expand";
  const result = evaluateN1(currentTag, previousTag, mode);
  const json = process.argv.includes("--json");
  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`[n1-check] ${previousTag} -> ${currentTag} (${mode})`);
    console.log(`[n1-check] prefix: ${result.prefix ? "yes" : "no"}`);
    console.log(
      `[n1-check] added migrations: ${result.added.length ? result.added.join(", ") : "none"}`,
    );
    if (
      result.nonExpand.length &&
      (mode === "expand" || result.contract.length !== result.nonExpand.length)
    ) {
      console.error(
        `[n1-check] BLOCK: unexpected non-expand migration(s): ${result.nonExpand.join(", ")}`,
      );
    }
    console.log(`[n1-check] ${result.compatible ? "compatible" : "NOT compatible"}`);
  }

  const stateTag = argValue("--tag");
  if (stateTag) {
    updateState(stateTag, argValue("--sha") ?? "unknown", {
      n1: {
        previous: previousTag,
        current: currentTag,
        mode: result.mode,
        compatible: result.compatible,
        checkedAt: new Date().toISOString(),
        nonExpand: result.nonExpand,
        contract: result.contract,
      },
    });
  }

  if (!result.compatible) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (error) {
    console.error("[n1-check] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
