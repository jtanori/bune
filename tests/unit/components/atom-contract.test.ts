import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { componentManifest, plannedComponents } from "@/components/ui/manifest";

const UI_DIR = path.resolve(process.cwd(), "src/components/ui");

function uiFiles(): string[] {
  return fs
    .readdirSync(UI_DIR)
    .filter((name) => name.endsWith(".tsx"))
    .sort();
}

/**
 * Removes block and line comments before scanning.
 *
 * Prose is allowed to *name* a forbidden thing (`"no dark: variants"` in a doc
 * comment, a cross-reference to `@/modules/pricing`), so the gates below read
 * only executable source. Without this the check would fail on its own
 * documentation, which would push authors to delete the explanation.
 */
export function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function uiSources(): Array<{ file: string; source: string }> {
  return fs
    .readdirSync(UI_DIR)
    .filter((name) => (name.endsWith(".ts") || name.endsWith(".tsx")) && name !== "manifest.ts")
    .sort()
    .map((name) => ({
      file: path.join("src/components/ui", name),
      source: stripComments(fs.readFileSync(path.join(UI_DIR, name), "utf8")),
    }));
}

/** Every atom file the issue lists, mapped to its export. */
const REQUIRED_ATOMS: Array<[file: string, component: string]> = [
  ["button.tsx", "Button"],
  ["icon-button.tsx", "IconButton"],
  ["input.tsx", "Input"],
  ["textarea.tsx", "Textarea"],
  ["select.tsx", "Select"],
  ["checkbox.tsx", "Checkbox"],
  ["radio.tsx", "Radio"],
  ["switch.tsx", "Switch"],
  ["label.tsx", "Label"],
  ["field.tsx", "Field"],
  ["card.tsx", "Card"],
  ["badge.tsx", "Badge"],
  ["alert.tsx", "Alert"],
  ["spinner.tsx", "Spinner"],
  ["skeleton.tsx", "Skeleton"],
  ["separator.tsx", "Separator"],
  ["visually-hidden.tsx", "VisuallyHidden"],
  ["money.tsx", "Money"],
  ["table.tsx", "Table"],
  ["empty-state.tsx", "EmptyState"],
  ["error-state.tsx", "ErrorState"],
  ["page-header.tsx", "PageHeader"],
];

describe("atom import boundary (AC-04)", () => {
  const FORBIDDEN = [
    "server-only",
    "@/modules/",
    "@/app/",
    "@/infrastructure/",
    "@/config/legal",
    "@/config/store.config",
    "next/headers",
    "next/navigation",
    "next/cache",
    "drizzle-orm",
    "process.env",
  ];

  it("never imports app, modules, infrastructure, server-only, env, or the DB", () => {
    // Import specifiers only: a doc comment may legitimately name a module that
    // the atom must not import.
    const specifier = /(?:from|require\()\s*["']([^"']+)["']/g;
    const violations = uiSources().flatMap(({ file, source }) =>
      [...source.matchAll(specifier)]
        .map((match) => match[1] ?? "")
        .filter((spec) => FORBIDDEN.some((token) => spec.startsWith(token) || spec === token))
        .map((spec) => `${file}: ${spec}`),
    );
    expect(violations).toEqual([]);
  });

  it("declares no client boundary and no browser globals", () => {
    const violations = uiSources().flatMap(({ file, source }) => {
      const found: string[] = [];
      if (/^["']use client["'];?/m.test(source)) found.push(`${file}: "use client"`);
      for (const global of ["window.", "document.", "localStorage", "sessionStorage"]) {
        if (source.includes(global)) found.push(`${file}: ${global}`);
      }
      return found;
    });
    expect(violations).toEqual([]);
  });

  it("introduces no XSS path", () => {
    const violations = uiSources()
      .filter(({ source }) => source.includes("dangerouslySetInnerHTML"))
      .map(({ file }) => file);
    expect(violations).toEqual([]);
  });
});

describe("atom styling contract (AC-05)", () => {
  const PALETTE =
    /\b(?:bg|text|border|ring|outline|from|to|via|fill|stroke|divide|accent|caret|decoration)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:\d{2,3})\b/;

  it("contains no Tailwind palette classes", () => {
    const violations = uiSources().flatMap(({ file, source }) =>
      [...source.matchAll(new RegExp(PALETTE.source, "g"))].map((m) => `${file}: ${m[0]}`),
    );
    expect(violations).toEqual([]);
  });

  it("contains no hex colours", () => {
    const violations = uiSources().flatMap(({ file, source }) =>
      [...source.matchAll(/#[0-9a-fA-F]{3,8}\b/g)]
        // `id={`${...}-hint`}` style template fragments and colour-words are not
        // hex; this pattern only matches a # followed by hex digits.
        .map((m) => `${file}: ${m[0]}`),
    );
    expect(violations).toEqual([]);
  });

  it("contains no dark: variants", () => {
    const violations = uiSources()
      .filter(({ source }) => source.includes("dark:"))
      .map(({ file }) => file);
    expect(violations).toEqual([]);
  });

  it("contains no themeable inline styles", () => {
    const violations = uiSources()
      .filter(({ source }) => /style=\{\{/.test(source))
      .map(({ file }) => file);
    expect(violations).toEqual([]);
  });

  it("never removes focus without a visible replacement", () => {
    const violations = uiSources().flatMap(({ file, source }) => {
      const found: string[] = [];
      for (const match of source.matchAll(/["'`][^"'`]*\boutline-none\b[^"'`]*["'`]/g)) {
        if (!match[0].includes("focus-visible:outline-none")) found.push(`${file}: ${match[0]}`);
      }
      return found;
    });
    expect(violations).toEqual([]);
  });

  it("exposes a focus-visible ring on every interactive element", () => {
    const interactive = [
      "button.tsx",
      "icon-button.tsx",
      "input.tsx",
      "textarea.tsx",
      "select.tsx",
      "checkbox.tsx",
      "radio.tsx",
      "switch.tsx",
    ];
    for (const file of interactive) {
      const source = fs.readFileSync(path.join(UI_DIR, file), "utf8");
      // The ring lives in control-styles.ts and is imported by each control.
      expect(source, file).toMatch(/focusRing|focus-visible:ring-2/);
    }
  });
});

describe("atom inventory (AC-06/AC-07, manifest completeness)", () => {
  it("ships every atom the issue names", () => {
    const missing = REQUIRED_ATOMS.filter(([file]) => !fs.existsSync(path.join(UI_DIR, file)));
    expect(missing).toEqual([]);
    for (const [file, component] of REQUIRED_ATOMS) {
      const source = fs.readFileSync(path.join(UI_DIR, file), "utf8");
      expect(source, `${file} exports ${component}`).toMatch(
        new RegExp(`export (?:const|function) ${component}\\b`),
      );
      expect(source, `${file} declares data-slot`).toContain("data-slot");
    }
  });

  it("has a manifest entry for every ui/*.tsx file", () => {
    const manifestFiles = new Set(componentManifest.map((entry) => path.basename(entry.file)));
    const uncovered = uiFiles().filter((file) => !manifestFiles.has(file));
    expect(uncovered).toEqual([]);
  });

  it("never lists a component as planned once its file exists", () => {
    // Stream C shipped the storefront templates but left them in
    // `plannedComponents`, so the catalog advertised five built surfaces as
    // "deliberately not built yet". A planned entry whose file is on disk is
    // either a missing promotion or a stale entry; both are wrong.
    const shipped = plannedComponents.filter((entry) => {
      const candidates = [
        `src/components/surfaces/${entry.name.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()}.tsx`,
        `src/components/surfaces/storefront/${entry.name.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()}.tsx`,
        `src/components/ui/${entry.name.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()}.tsx`,
      ];
      return candidates.some((file) => fs.existsSync(path.resolve(process.cwd(), file)));
    });
    expect(shipped.map((entry) => entry.name)).toEqual([]);
  });

  it("points every manifest entry at a file that exists", () => {
    // Not just `ui/`: the surfaces added by ISS-203/204 live elsewhere, and an
    // entry naming a file that is not in the tree is an inventory of something
    // that does not exist. Widening this caught five Stream C entries whose
    // files were only present on `main`.
    const missing = componentManifest
      .filter((entry) => !fs.existsSync(path.resolve(process.cwd(), entry.file)))
      .map((entry) => entry.file);
    expect(missing).toEqual([]);
  });

  /**
   * Atoms that genuinely consume no visual token because they emit a single
   * utility (`sr-only`). Everything else must name the token families it uses, so
   * an empty list stays a deliberate, reviewable exception rather than a default.
   */
  // Token-free by nature, not by omission: a sr-only utility wrapper and the one
  // native hidden input (ISS-127) carry no styling to tokenise.
  const TOKEN_FREE_ATOMS = new Set(["VisuallyHidden", "NativeHiddenInput"]);
  /** Atoms introduced after the ISS-201 inventory, which owns its own `since`. */
  const LATER_ATOMS = new Set(["NativeHiddenInput"]);

  it("records complete, honest metadata for every atom", () => {
    // The atom contract covers the atoms built by ISS-201. Later issues may add
    // composable molecules under `ui/` (ISS-127 added `ConsentCheckbox`, a
    // Checkbox + policy-link molecule), and they still have to pass every
    // metadata check below; only the `since` pin stays scoped to ISS-201.
    const atoms = componentManifest.filter((entry) => entry.file.startsWith("src/components/ui/"));
    expect(atoms.length).toBeGreaterThanOrEqual(REQUIRED_ATOMS.length);
    for (const atom of atoms) {
      expect(atom.name, atom.file).toMatch(/^[A-Z]/);
      expect(atom.purpose.length, atom.name).toBeGreaterThan(20);
      expect(atom.whenToUse.length, atom.name).toBeGreaterThan(10);
      expect(atom.whenNotToUse.length, atom.name).toBeGreaterThan(10);
      expect(atom.ownerSurface.length, atom.name).toBeGreaterThan(0);
      if (TOKEN_FREE_ATOMS.has(atom.name)) {
        expect(atom.tokens, atom.name).toEqual([]);
      } else {
        expect(atom.tokens.length, atom.name).toBeGreaterThan(0);
      }
      expect(atom.a11y.length, atom.name).toBeGreaterThan(0);
      // The `since` pin scopes the ISS-201 inventory only; atoms added later by
      // another issue (ISS-127's hidden input) carry their own issue id.
      if (atom.layer === "atom" && !LATER_ATOMS.has(atom.name)) {
        expect(atom.since, atom.name).toBe("ISS-201");
      }
      expect(["stable", "beta", "deprecated"], atom.name).toContain(atom.status);
    }
  });

  it("no longer lists the built atoms as planned", () => {
    const built = new Set(componentManifest.map((entry) => entry.name));
    const stillPlanned = plannedComponents.filter((planned) => built.has(planned.name));
    expect(stillPlanned.map((entry) => entry.name)).toEqual([]);
  });

  it("does not duplicate a name within a layer", () => {
    const seen = new Map<string, number>();
    for (const entry of componentManifest) {
      const key = `${entry.layer}:${entry.name}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    expect([...seen.entries()].filter(([, count]) => count > 1)).toEqual([]);
  });
});
