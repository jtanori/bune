#!/usr/bin/env npx tsx
/**
 * generate-component-catalog.ts — render docs/specs/COMPONENT-CATALOG.md from
 * src/components/ui/manifest.ts.
 *
 * Usage:
 *   npm run catalog:build          # write the catalog
 *   npm run catalog:check          # fail if the catalog is stale
 *
 * The catalog is generated; never hand-edit it. Contract: DESIGN-SYSTEM_SPEC §4.10.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  componentManifest,
  plannedComponents,
  manifestMeta,
  type ComponentLayer,
  type ComponentManifestEntry,
} from "../src/components/ui/manifest";

const ROOT = resolve(__dirname, "..");
export const CATALOG_PATH = resolve(ROOT, "docs/specs/COMPONENT-CATALOG.md");
const LAYERS: ComponentLayer[] = ["atom", "molecule", "organism", "surface"];
const LABELS: Record<ComponentLayer, string> = {
  atom: "Atoms",
  molecule: "Molecules",
  organism: "Organisms",
  surface: "Surfaces",
};

function cell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

/**
 * Empty token lists must say why they are empty. Do not infer migration status
 * from `since`: age and implementation are independent facts.
 */
function tokensCell(entry: Pick<ComponentManifestEntry, "name" | "tokens" | "tokenMode">): string {
  if (entry.tokens.length > 0) return entry.tokens.join(", ");
  switch (entry.tokenMode) {
    case "migration-pending":
      return "migration pending";
    case "utility-only":
      return "none (utility only)";
    case "composition-only":
      return "delegated (composition only)";
    default:
      throw new Error(`Component ${entry.name} has no tokens and no tokenMode.`);
  }
}

function summaryLines(): string[] {
  const layerCounts = LAYERS.map(
    (layer) => `${componentManifest.filter((entry) => entry.layer === layer).length} ${layer}`,
  );
  const buildCandidates = plannedComponents.filter(
    (entry) => entry.disposition === "build-candidate",
  ).length;
  const inlineNotes = plannedComponents.filter(
    (entry) => entry.disposition === "inline-note",
  ).length;
  const tokenized = componentManifest.filter((entry) => entry.tokens.length > 0).length;
  const migrationPending = componentManifest.filter(
    (entry) => entry.tokenMode === "migration-pending",
  ).length;
  const utilityOnly = componentManifest.filter(
    (entry) => entry.tokenMode === "utility-only",
  ).length;
  const compositionOnly = componentManifest.filter(
    (entry) => entry.tokenMode === "composition-only",
  ).length;

  return [
    "## Summary",
    "",
    `- **Built entries:** ${componentManifest.length} (${layerCounts.join(", ")}).`,
    `- **Planned catalog entries:** ${plannedComponents.length} (${buildCandidates} standalone build candidates; ${inlineNotes} inline-only note).`,
    `- **Token status:** ${tokenized} tokenized; ${migrationPending} migration pending; ${utilityOnly} utility-only; ${compositionOnly} composition-only wrappers whose children/templates own styling.`,
    "",
  ];
}

export function renderCatalog(): string {
  const lines: string[] = [
    "<!-- GENERATED FILE — do not edit. Run `npm run catalog:build`. Source: src/components/ui/manifest.ts -->",
    "",
    "# Component Catalog",
    "",
    `Manifest version: \`${manifestMeta.version}\`.`,
    "",
    "This is the inventory of record. Before creating UI, search here by role and by synonym.",
    "If an entry covers the role, reuse or extend it; do not add a second component for the same",
    "role and layer. Full rules: `docs/specs/DESIGN-SYSTEM_SPEC.md` §4.10 and",
    "`docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`.",
    "",
    "Token status is explicit: `migration pending` marks palette/migration debt; `none (utility only)`",
    "marks a component with no visual token decision; `delegated (composition only)` marks a",
    "transparent wrapper whose child/template owns the visual tokens.",
    "",
    `> Status: \`stable\` = use it; \`beta\` = use with care and expect a migration; \`deprecated\` = do not add new uses (see \`replacedBy\`).`,
    "",
    ...summaryLines(),
  ];

  for (const layer of LAYERS) {
    const entries = componentManifest
      .filter((entry) => entry.layer === layer)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (entries.length === 0) continue;
    lines.push(`## ${LABELS[layer]}`, "");
    lines.push(
      "| Component | Status | Purpose | Use when | Do not use when | Owner surface | Tokens | A11y | File |",
    );
    lines.push("|---|---|---|---|---|---|---|---|---|");
    for (const entry of entries) {
      const status =
        entry.status === "deprecated" && entry.replacedBy
          ? `deprecated → ${entry.replacedBy}`
          : entry.status;
      lines.push(
        `| **${cell(entry.name)}** | ${cell(status)} | ${cell(entry.purpose)} | ${cell(entry.whenToUse)} | ${cell(entry.whenNotToUse)} | ${cell(entry.ownerSurface.join(", "))} | ${cell(tokensCell(entry))} | ${cell(entry.a11y.join("; "))} | \`${cell(entry.file)}\` |`,
      );
    }
    lines.push("");
  }

  lines.push("## Planned / not yet built and inline notes", "");
  lines.push(
    "Build-candidate rows are not built yet; create the listed capability only with its issue and",
    "a current consumer. An `inline only` row records current composition and is not a request to",
    "extract a standalone component.",
    "",
  );
  lines.push("| Component | Layer | Disposition | Purpose | Current state | Issue / context |");
  lines.push("|---|---|---|---|---|---|");
  for (const layer of LAYERS) {
    const entries = plannedComponents
      .filter((entry) => entry.layer === layer)
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const disposition = entry.disposition === "inline-note" ? "inline only" : "build candidate";
      lines.push(
        `| ${cell(entry.name)} | ${layer} | ${disposition} | ${cell(entry.purpose)} | ${cell(entry.currentState)} | ${cell(entry.issue)} |`,
      );
    }
  }
  lines.push("");
  lines.push("## How to add an entry", "");
  lines.push(
    "1. Reuse or extend an existing entry first.",
    "2. If new, classify the layer.",
    "3. Add the component.",
    "4. Add a manifest entry with purpose/whenToUse/whenNotToUse/status/owner/tokens/a11y.",
    "5. Run `npm run catalog:build` and `npm run catalog:check`.",
    "6. Add a unit contract test; see the contributor guide.",
    "",
  );
  return lines.join("\n");
}

function runCli(): void {
  const generated = renderCatalog();

  if (process.argv.includes("--check")) {
    let current = "";
    try {
      current = readFileSync(CATALOG_PATH, "utf8");
    } catch {
      console.error(`[catalog] MISSING ${CATALOG_PATH}`);
      process.exitCode = 1;
      return;
    }
    if (current !== generated) {
      console.error(
        "[catalog] STALE: docs/specs/COMPONENT-CATALOG.md does not match the manifest.",
      );
      console.error("[catalog] Run `npm run catalog:build` and commit the result.");
      process.exitCode = 1;
      return;
    }
    console.log("[catalog] OK");
    return;
  }

  writeFileSync(CATALOG_PATH, generated);
  console.log(`[catalog] wrote ${CATALOG_PATH}`);
}

// Importing this module for a test must never rewrite the generated catalog.
if (process.argv[1] && resolve(process.argv[1]) === resolve(__filename)) {
  runCli();
}
