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
} from "../src/components/ui/manifest";

const ROOT = resolve(__dirname, "..");
const TARGET = resolve(ROOT, "docs/specs/COMPONENT-CATALOG.md");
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
 * An empty token list is honest but ambiguous, so the catalog says which kind it
 * is: a pre-atom component still using palette classes is "migration pending",
 * while a component built after the token foundation that consumes no visual
 * token is "none (utility only)". Conflating the two would hide migration debt.
 */
function tokensCell(entry: { tokens: string[]; since: string }): string {
  if (entry.tokens.length > 0) return entry.tokens.join(", ");
  return entry.since.startsWith("pre-") ? "migration pending" : "none (utility only)";
}

function render(): string {
  const lines: string[] = [
    "<!-- GENERATED FILE — do not edit. Run `npm run catalog:build`. Source: src/components/ui/manifest.ts -->",
    "",
    "# Component Catalog",
    "",
    `Manifest version: \`${manifestMeta.version}\`.`,
    "",
    "This is the inventory of record. Before creating UI, search here by role and by synonym.",
    "If an entry covers the role, reuse or extend it; do not add a second component for the same",
    "role and layer. Full rules: `docs/specs/DESIGN-SYSTEM-SPEC.md` §4.10 and",
    "`docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`.",
    "",
    `> Status: \`stable\` = use it; \`beta\` = use with care and expect a migration; \`deprecated\` = do not add new uses (see \`replacedBy\`).`,
    "",
  ];

  for (const layer of LAYERS) {
    const entries = componentManifest
      .filter((e) => e.layer === layer)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (entries.length === 0) continue;
    lines.push(`## ${LABELS[layer]}`, "");
    lines.push(
      "| Component | Status | Purpose | Use when | Do not use when | Owner surface | Tokens | A11y | File |",
    );
    lines.push("|---|---|---|---|---|---|---|---|---|");
    for (const e of entries) {
      const status =
        e.status === "deprecated" && e.replacedBy ? `deprecated → ${e.replacedBy}` : e.status;
      lines.push(
        `| **${cell(e.name)}** | ${cell(status)} | ${cell(e.purpose)} | ${cell(e.whenToUse)} | ${cell(e.whenNotToUse)} | ${cell(e.ownerSurface.join(", "))} | ${cell(tokensCell(e))} | ${cell(e.a11y.join("; "))} | \`${cell(e.file)}\` |`,
      );
    }
    lines.push("");
  }

  lines.push("## Planned / not yet built", "");
  lines.push(
    "These are deliberately not built yet. Do not create an ad-hoc version; build the listed issue",
    "instead. A `Later` capability needs a promotion issue before it becomes buildable.",
    "",
  );
  lines.push("| Component | Layer | Purpose | Issue |");
  lines.push("|---|---|---|---|");
  for (const layer of LAYERS) {
    const entries = plannedComponents
      .filter((e) => e.layer === layer)
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      lines.push(`| ${cell(e.name)} | ${layer} | ${cell(e.purpose)} | ${cell(e.issue)} |`);
    }
  }
  lines.push("");
  lines.push("## How to add an entry", "");
  lines.push(
    "1. Reuse or extend an existing entry first. 2. If new, classify the layer. 3. Add the component.",
    "4. Add a manifest entry with purpose/whenToUse/whenNotToUse/status/owner/tokens/a11y.",
    "5. Run `npm run catalog:build`. 6. Add a test. See the contributor guide for the full recipe.",
    "",
  );
  return lines.join("\n");
}

const generated = render();

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(TARGET, "utf8");
  } catch {
    console.error(`[catalog] MISSING ${TARGET}`);
    process.exit(1);
  }
  if (current !== generated) {
    console.error("[catalog] STALE: docs/specs/COMPONENT-CATALOG.md does not match the manifest.");
    console.error("[catalog] Run `npm run catalog:build` and commit the result.");
    process.exit(1);
  }
  console.log("[catalog] OK");
} else {
  writeFileSync(TARGET, generated);
  console.log(`[catalog] wrote ${TARGET}`);
}
