import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG_PATH, renderCatalog } from "../../scripts/generate-component-catalog";
import {
  componentManifest,
  plannedComponents,
  type ComponentLayer,
  type ComponentManifestEntry,
  type ComponentTokenMode,
} from "../../src/components/ui/manifest";

const ROOT = resolve(__dirname, "../..");
const COMPONENTS_ROOT = resolve(ROOT, "src/components");
const LAYERS: ComponentLayer[] = ["atom", "molecule", "organism", "surface"];
const TOKEN_MODES = ["migration-pending", "utility-only", "composition-only"] as const;

const PALETTE_CLASS =
  /\b(?:bg|text|border|ring|outline|shadow|from|via|to|fill|stroke|divide)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{1,3})?(?:\/\d{1,3})?\b/;
const SEMANTIC_TOKEN_CLASS =
  /\b(?:bg|text|border|ring|outline|shadow|from|via|to|fill|stroke|divide)-(?:surface|fg|brand|action|status|border|focus|overlay|skeleton|chart|selection)-[a-z0-9-]+(?:\/\d{1,3})?\b/;

function sourceWithoutComments(file: string): string {
  return readFileSync(resolve(ROOT, file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

function isComponentTsxFile(name: string): boolean {
  return name.endsWith(".tsx") && !/\.(?:test|spec)\.tsx$/.test(name);
}

function componentTsxFiles(directory = COMPONENTS_ROOT): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = resolve(directory, entry.name);
    if (entry.isDirectory()) return componentTsxFiles(absolute);
    return entry.isFile() && isComponentTsxFile(entry.name)
      ? [relative(ROOT, absolute).split(sep).join("/")]
      : [];
  });
}

function hasPaletteClass(entry: ComponentManifestEntry): boolean {
  return PALETTE_CLASS.test(sourceWithoutComments(entry.file));
}

function hasSemanticTokenClass(entry: ComponentManifestEntry): boolean {
  return SEMANTIC_TOKEN_CLASS.test(sourceWithoutComments(entry.file));
}

describe("component catalog contract", () => {
  it("excludes co-located test and spec files from the component inventory", () => {
    expect(isComponentTsxFile("button.tsx")).toBe(true);
    expect(isComponentTsxFile("button.test.tsx")).toBe(false);
    expect(isComponentTsxFile("button.spec.tsx")).toBe(false);
  });

  it("matches the generated catalog exactly and derives summary counts from the manifest", () => {
    const generated = renderCatalog();
    const layerSummary = LAYERS.map(
      (layer) => `${componentManifest.filter((entry) => entry.layer === layer).length} ${layer}`,
    ).join(", ");
    const buildCandidates = plannedComponents.filter(
      (entry) => entry.disposition === "build-candidate",
    ).length;
    const inlineNotes = plannedComponents.filter(
      (entry) => entry.disposition === "inline-note",
    ).length;
    const tokenized = componentManifest.filter((entry) => entry.tokens.length > 0).length;

    expect(readFileSync(CATALOG_PATH, "utf8")).toBe(generated);
    expect(generated).toContain(
      `- **Built entries:** ${componentManifest.length} (${layerSummary}).`,
    );
    expect(generated).toContain(
      `- **Planned catalog entries:** ${plannedComponents.length} (${buildCandidates} standalone build candidates; ${inlineNotes} inline-only note).`,
    );
    expect(generated).toContain(`- **Token status:** ${tokenized} tokenized;`);
  });

  it("covers each component TSX file once or more and has no manifest-only paths", () => {
    const sourceFiles = new Set(componentTsxFiles());
    const manifestFiles = new Set(componentManifest.map((entry) => entry.file));
    const uncovered = [...sourceFiles].filter((file) => !manifestFiles.has(file));
    const missingFromSource = [...manifestFiles].filter((file) => !sourceFiles.has(file));

    expect(uncovered).toEqual([]);
    expect(missingFromSource).toEqual([]);
  });

  it("has unique names, valid layers/statuses, existing files, and complete metadata", () => {
    const names = componentManifest.map((entry) => entry.name);
    expect(new Set(names).size).toBe(names.length);

    for (const entry of componentManifest) {
      expect(entry.name).toMatch(/^[A-Z][A-Za-z0-9]*$/);
      expect(LAYERS).toContain(entry.layer);
      expect(["stable", "beta", "deprecated"]).toContain(entry.status);
      expect(entry.file).toMatch(/^src\/components\/.+\.tsx$/);
      expect(entry.file.split("/")).not.toContain("..");
      expect(statSync(resolve(ROOT, entry.file)).isFile()).toBe(true);
      expect(entry.purpose.trim().length).toBeGreaterThan(0);
      expect(entry.whenToUse.trim().length).toBeGreaterThan(0);
      expect(entry.whenNotToUse.trim().length).toBeGreaterThan(0);
      expect(entry.since.trim().length).toBeGreaterThan(0);
      expect(entry.ownerSurface.length).toBeGreaterThan(0);
      expect(entry.ownerSurface.every((surface) => surface.trim().length > 0)).toBe(true);
      expect(Array.isArray(entry.tokens)).toBe(true);
      expect(entry.tokens.every((token) => token.trim().length > 0)).toBe(true);
      expect(entry.a11y.length).toBeGreaterThan(0);
      expect(entry.a11y.every((note) => note.trim().length > 0)).toBe(true);

      if (entry.tokens.length > 0) {
        expect(entry.tokenMode).toBeUndefined();
      } else {
        expect(TOKEN_MODES).toContain(entry.tokenMode);
      }
    }
  });

  it("keeps token claims honest and validates each empty-token mode", () => {
    const byMode: Record<ComponentTokenMode, ComponentManifestEntry[]> = {
      "migration-pending": componentManifest.filter(
        (entry) => entry.tokenMode === "migration-pending",
      ),
      "utility-only": componentManifest.filter((entry) => entry.tokenMode === "utility-only"),
      "composition-only": componentManifest.filter(
        (entry) => entry.tokenMode === "composition-only",
      ),
    };

    const productDetailClient = componentManifest.find(
      (entry) => entry.name === "ProductDetailClient",
    );
    expect(productDetailClient?.tokens).toContain("space-12");
    expect(productDetailClient?.tokenMode).toBeUndefined();

    const revokeSessionsForm = componentManifest.find(
      (entry) => entry.name === "RevokeSessionsForm",
    );
    expect(revokeSessionsForm?.tokens).toContain("space-2");
    expect(revokeSessionsForm?.tokenMode).toBeUndefined();

    for (const entry of byMode["migration-pending"]) {
      expect(entry.tokens).toEqual([]);
      expect(hasPaletteClass(entry)).toBe(true);
    }

    for (const mode of ["utility-only", "composition-only"] as const) {
      for (const entry of byMode[mode]) {
        expect(entry.tokens).toEqual([]);
        expect(hasPaletteClass(entry)).toBe(false);
        expect(hasSemanticTokenClass(entry)).toBe(false);
      }
    }

    for (const entry of componentManifest.filter((item) => item.tokens.length > 0)) {
      expect(entry.tokenMode).toBeUndefined();
    }
  });

  it("wires catalog freshness into local and CI verification with ISS-207 coordination", () => {
    const verify = readFileSync(resolve(ROOT, "scripts/verify.sh"), "utf8");
    expect(verify).toContain("Gate 2b: Component catalog freshness");
    expect(verify).toContain("npm run catalog:check");
    expect(verify).toContain("ISS-207");

    const workflow = readFileSync(resolve(ROOT, ".github/workflows/ci.yml"), "utf8");
    expect(workflow).toContain("Gate 2c - Component catalog freshness");
    expect(workflow).toContain("run: npm run catalog:check");
    expect(workflow).toContain("ISS-210 wires catalog freshness");
  });

  it("keeps planned notes and their component guidance aligned", () => {
    const builtNames = new Set(componentManifest.map((entry) => entry.name));
    const plannedNames = plannedComponents.map((entry) => entry.name);
    expect(new Set(plannedNames).size).toBe(plannedNames.length);
    expect(plannedNames.filter((name) => builtNames.has(name))).toEqual([]);
    for (const entry of plannedComponents) {
      expect(LAYERS).toContain(entry.layer);
      expect(entry.purpose.trim().length).toBeGreaterThan(0);
      expect(entry.currentState.trim().length).toBeGreaterThan(0);
      expect(entry.issue.trim().length).toBeGreaterThan(0);
    }

    expect(plannedNames).not.toContain("FormField");
    expect(plannedComponents.find((entry) => entry.name === "SearchField")).toMatchObject({
      disposition: "inline-note",
      currentState: expect.stringContaining("AdminFilterBar"),
    });

    const spec = readFileSync(resolve(ROOT, "docs/specs/DESIGN-SYSTEM_SPEC.md"), "utf8");
    expect(spec).toContain("`Field` atom owns label/control/hint/error composition");
    expect(spec).toContain("SearchField (inline-only note)");
    expect(spec).not.toContain("FormField / SearchField / PriceBlock / QuantityStepper");
    expect(spec).toContain(
      "The manifest records the component layer; the filesystem follows the existing domain or surface",
    );
    expect(spec).toContain("Do not create new `patterns/` or `blocks/` directories");
    expect(spec).not.toContain("patterns/    molecules");
    expect(spec).not.toContain("blocks/      cross-domain organisms");
    expect(spec).not.toContain("ui/patterns/blocks");

    const componentPrompt = readFileSync(
      resolve(ROOT, "docs/prompts/COMPONENT_BUILD_PROMPT.md"),
      "utf8",
    );
    expect(componentPrompt).toContain("docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md");
    expect(componentPrompt).toContain("existing domain or surface folder that owns the role");
    expect(componentPrompt).toContain("Do not create new patterns/ or blocks/");
    expect(componentPrompt).not.toContain("patterns (molecule), blocks (organism)");

    const themingSpec = readFileSync(resolve(ROOT, "docs/specs/THEMING_SPEC.md"), "utf8");
    expect(themingSpec).toContain("component's token consumption from the manifest");
    expect(themingSpec).toContain("`ProductDetailClient` uses `space-12`");

    const pagesSpec = readFileSync(resolve(ROOT, "docs/specs/PAGES_SPEC.md"), "utf8");
    expect(pagesSpec).toContain("`ProductDetailClient`'s root `gap-12` maps to");
    expect(pagesSpec).toContain("the `space-12` token");
  });

  it("requires a live replacement for every deprecated entry", () => {
    const byName = new Map(componentManifest.map((entry) => [entry.name, entry]));

    for (const entry of componentManifest) {
      if (entry.status === "deprecated") {
        expect(entry.replacedBy, `${entry.name} must name its replacement`).toBeTruthy();
        expect(entry.replacedBy).not.toBe(entry.name);
        expect(byName.has(entry.replacedBy!)).toBe(true);
        expect(byName.get(entry.replacedBy!)?.status).not.toBe("deprecated");
      } else {
        expect(entry.replacedBy).toBeUndefined();
      }
    }
  });

  it("keeps the contributor guide, standard, and shared templates linked", () => {
    const references = [
      "docs/specs/DESIGN-SYSTEM_SPEC.md",
      "docs/specs/COMPONENT-CATALOG.md",
      "docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md",
    ];
    const templates = [
      ".github/PULL_REQUEST_TEMPLATE.md",
      ".github/ISSUE_TEMPLATE/feature.md",
      ".github/ISSUE_TEMPLATE/bug.md",
      ".github/ISSUE_TEMPLATE/epic.md",
      ".github/ISSUE_TEMPLATE/plan.md",
    ];

    const guide = readFileSync(resolve(ROOT, "docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md"), "utf8");
    const issueStandard = readFileSync(
      resolve(ROOT, "docs/agent-workflow/ISSUE-STANDARD.md"),
      "utf8",
    );
    const agents = readFileSync(resolve(ROOT, "AGENTS.md"), "utf8");
    const readme = readFileSync(resolve(ROOT, "README.md"), "utf8");

    for (const reference of references.slice(0, 2)) expect(guide).toContain(reference);
    for (const reference of references) expect(issueStandard).toContain(reference);
    expect(guide).toContain("AdminStatusBadge");
    expect(guide).not.toContain("AdminStatusBadge` is planned");
    expect(guide).not.toContain(
      "Place it in `ui/` (atom), `patterns/` (molecule), `blocks/` (organism).",
    );
    expect(agents).toContain("docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md");
    expect(agents).toContain("docs/specs/COMPONENT-CATALOG.md");
    expect(readme).toContain("docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md");
    expect(readme).toContain("docs/specs/COMPONENT-CATALOG.md");

    const featureTemplate = readFileSync(
      resolve(ROOT, ".github/ISSUE_TEMPLATE/feature.md"),
      "utf8",
    );
    expect(featureTemplate).toContain("## UI / Component Catalog (if applicable)");
    expect(featureTemplate).not.toContain("<!-- UI work:");

    for (const file of templates) {
      const template = readFileSync(resolve(ROOT, file), "utf8");
      for (const reference of references) expect(template).toContain(reference);
      expect(template).toContain("ISS-206 (#112)");
      expect(template).toContain("npm run catalog:build");
      expect(template).toContain("npm run catalog:check");
      expect(template.toLowerCase()).toContain("closest");
    }
  });
});
