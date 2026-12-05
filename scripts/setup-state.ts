/**
 * Print the first-run setup wizard state (ISS-131).
 *
 *   npx tsx scripts/setup-state.ts
 *   npx tsx scripts/setup-state.ts --json
 *
 * Read-only. Useful in a support call: it answers "why does the nav still say
 * setup is incomplete" without opening the admin UI, and it degrades to
 * warnings rather than throwing when the database is unreachable — the same
 * behaviour the page has, so the CLI cannot report a healthier state than the
 * operator sees.
 */
import { readSetupState } from "../src/modules/setup/wizard";

async function main() {
  const asJson = process.argv.includes("--json");
  const state = await readSetupState();

  if (asJson) {
    console.log(JSON.stringify(state, null, 2));
    return;
  }

  console.log(`setup: ${state.complete ? "complete" : "incomplete"}  mode: ${state.mode}`);
  for (const step of state.steps) {
    console.log(`  [${step.complete ? "x" : " "}] ${step.title} — ${step.detail}`);
  }
  if (state.warnings.length) {
    console.log(`\nwarnings shown at GO LIVE (${state.warnings.length}):`);
    for (const warning of state.warnings) console.log(`  - ${warning}`);
  }
}

// tsx compiles this file as CommonJS, where top-level await is unavailable.
void main();
