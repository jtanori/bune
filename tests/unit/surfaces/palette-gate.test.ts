import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatGrid } from "@/components/surfaces/admin/admin-stat-card";
import { Label } from "@/components/ui/label";
import { componentManifest, plannedComponents } from "@/components/ui/manifest";

/**
 * ISS-203 static gates (AC-06 palette, AC-07 size) and the surface import
 * boundary (AC-01/§5.2 rule 5).
 *
 * Scope is exactly what Stream B owns. The five ISS-202 files (`login`,
 * `register`, `admin/setup`, `admin/products/new`,
 * `admin/products/[id]/edit/product-details-form`) are excluded by name and
 * listed as the known remainder in
 * `docs/planning/ISS-203-STREAM-B-CONTRACT.md` §7: they still count toward the
 * *combined* AC-06, which closes when Stream A lands its migration.
 */

const ROOT = process.cwd();
const SURFACES_ADMIN = path.join(ROOT, "src/components/surfaces/admin");
const SURFACES_ACCOUNT = path.join(ROOT, "src/components/surfaces/account");
const ADMIN_APP = path.join(ROOT, "src/app/[locale]/admin");
const ACCOUNT_APP = path.join(ROOT, "src/app/[locale]/account");
const ACCOUNT_COMPONENTS = path.join(ROOT, "src/components/account");
const COMPLIANCE_COMPONENTS = path.join(ROOT, "src/components/compliance");
const SETTINGS_COMPONENTS = path.join(ROOT, "src/components/settings");

/** Files owned by Stream A (ISS-202). Not edited or gated from this branch. */
const STREAM_A_FILES = new Set([
  "src/app/[locale]/login/page.tsx",
  "src/app/[locale]/register/page.tsx",
  "src/app/[locale]/admin/setup/page.tsx",
  "src/app/[locale]/admin/products/new/page.tsx",
  "src/app/[locale]/admin/products/[id]/edit/product-details-form.tsx",
]);

const PALETTE =
  /(?:^|[\s"'`:])(?:bg|text|border|ring|divide|outline|from|to|via|fill|stroke|accent|caret|decoration|placeholder|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:\d{2,3})(?![\w-])/g;

/**
 * Strips block and line comments so prose that *names* a forbidden class (the
 * surfaces document the old `bg-zinc-900` variants they replaced) is not
 * counted as executable styling.
 */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
}

function rel(file: string): string {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

/** Every file this stream migrated or created and gated for AC-06 / AC-07. */
function ownedFiles(): string[] {
  return [
    ...walk(SURFACES_ADMIN),
    ...walk(SURFACES_ACCOUNT),
    ...walk(ADMIN_APP),
    ...walk(ACCOUNT_APP),
    ...walk(ACCOUNT_COMPONENTS),
    ...walk(COMPLIANCE_COMPONENTS),
    ...walk(SETTINGS_COMPONENTS),
  ]
    .filter((file) => !STREAM_A_FILES.has(rel(file)))
    .sort();
}

describe("AC-06 — zero palette classes", () => {
  it("scans a non-trivial set of owned files", () => {
    expect(ownedFiles().length).toBeGreaterThan(30);
  });

  it("contains no Tailwind palette utility in any owned file", () => {
    const violations = ownedFiles().flatMap((file) => {
      const source = stripComments(fs.readFileSync(file, "utf8"));
      return [...source.matchAll(PALETTE)].map((match) => `${rel(file)}: ${match[0].trim()}`);
    });
    expect(
      violations,
      `palette utilities are not themeable — use the token utilities ` +
        `(bg-surface-*, text-fg-*, border-border-*, text-status-*):\n${violations.join("\n")}`,
    ).toEqual([]);
  });

  it("contains no hex colours in an owned .tsx file", () => {
    const violations = ownedFiles().flatMap((file) => {
      const source = stripComments(fs.readFileSync(file, "utf8"));
      return [...source.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(
        (match) => `${rel(file)}: ${match[0]}`,
      );
    });
    expect(violations).toEqual([]);
  });

  it("contains no dark: variants (mode is a token concern, not a class prefix)", () => {
    const violations = ownedFiles()
      .filter((file) => stripComments(fs.readFileSync(file, "utf8")).includes("dark:"))
      .map(rel);
    expect(violations).toEqual([]);
  });
});

describe("AC-07 — no admin page over 250 lines without extraction", () => {
  const ADMIN_PAGE_LIMIT = 250;

  it("keeps every owned admin/account page under the ceiling", () => {
    // AC-07 is about pages: a page that grows past the ceiling must extract a
    // surface or an organism (the `*-sections`/`*-regions` modules next to it).
    const over = ownedFiles()
      .filter((file) => rel(file).endsWith("/page.tsx"))
      .map((file) => ({ file: rel(file), lines: fs.readFileSync(file, "utf8").split("\n").length }))
      .filter((entry) => entry.lines > ADMIN_PAGE_LIMIT);
    expect(
      over,
      `extract a surface/organism instead of growing the file:\n${over
        .map((entry) => `${entry.file}: ${entry.lines} lines`)
        .join("\n")}`,
    ).toEqual([]);
  });
});

describe("surface import boundary (§5.2 rule 5)", () => {
  const FORBIDDEN = [
    "@/modules/",
    "@/infrastructure/",
    "@/app/",
    "next/headers",
    "next/cache",
    "server-only",
    "drizzle-orm",
    "process.env",
  ];

  it("never lets a surface import modules, infrastructure, app code, or env", () => {
    const specifier = /(?:from|require\()\s*["']([^"']+)["']/g;
    const violations = [...walk(SURFACES_ADMIN), ...walk(SURFACES_ACCOUNT)].flatMap((file) => {
      const source = stripComments(fs.readFileSync(file, "utf8"));
      return [...source.matchAll(specifier)]
        .map((match) => match[1] ?? "")
        .filter((spec) => FORBIDDEN.some((token) => spec.startsWith(token) || spec === token))
        .map((spec) => `${rel(file)}: ${spec}`);
    });
    expect(violations).toEqual([]);
  });

  it("never reads env directly, which the import check cannot see", () => {
    // `FORBIDDEN` lists `process.env`, but the specifier check above only looks
    // at `from`/`require()` targets, so `const x = process.env.FOO` inside a
    // surface passed unnoticed. Checked on the comment-stripped source instead.
    const envPattern = /process\s*\.\s*env\b/g;
    const violations = [...walk(SURFACES_ADMIN), ...walk(SURFACES_ACCOUNT)].flatMap((file) => {
      const source = stripComments(fs.readFileSync(file, "utf8"));
      return [...source.matchAll(envPattern)].map(() => rel(file));
    });
    expect(violations).toEqual([]);
  });

  it("declares no density prop on a surface (density is the root html attribute)", () => {
    const violations = [...walk(SURFACES_ADMIN), ...walk(SURFACES_ACCOUNT)].flatMap((file) => {
      const source = stripComments(fs.readFileSync(file, "utf8"));
      // A prop *type* named density, not a doc mention of `data-density`.
      const match = /\bdensity\??\s*:\s*/.exec(source);
      return match ? [`${rel(file)}: ${match[0]}`] : [];
    });
    expect(violations).toEqual([]);
  });

  it('keeps `"use client"` to the control that owns browser state', () => {
    const clientFiles = [...walk(SURFACES_ADMIN), ...walk(SURFACES_ACCOUNT)]
      .filter((file) => /^["']use client["'];?/m.test(fs.readFileSync(file, "utf8")))
      .map(rel);
    expect(clientFiles).toEqual(["src/components/surfaces/admin/density-switch.tsx"]);
  });
});

describe("catalog integration (ISS-203 §6 handoff)", () => {
  it("keeps every surface entry reachable from the generated catalog", () => {
    // The §6 handoff only counts as done when the entry is in the manifest AND
    // the catalog has been regenerated from it. Checking the manifest alone
    // would pass on a stale catalog.
    const catalog = fs.readFileSync(path.join(ROOT, "docs/specs/COMPONENT-CATALOG.md"), "utf8");
    const names = componentManifest
      .filter((entry) => entry.file.startsWith("src/components/surfaces/"))
      .map((entry) => entry.name);

    expect(names.length).toBeGreaterThanOrEqual(17);
    const absent = names.filter((name) => !catalog.includes(`**${name}**`));
    expect(absent, `manifest entries missing from the catalog: ${absent.join(", ")}`).toEqual([]);
  });

  it("keeps the advertised planned list honest", () => {
    // A planned component whose file exists is either a missing promotion or a
    // stale entry. Stream C shipped five templates and left them planned.
    const catalog = fs.readFileSync(path.join(ROOT, "docs/specs/COMPONENT-CATALOG.md"), "utf8");
    const plannedSection = catalog.slice(catalog.indexOf("## Planned / not yet built"));
    for (const entry of plannedComponents) {
      expect(plannedSection).toContain(entry.name);
    }
  });
});

describe("e2e selector contract (ISS-203 migration guard)", () => {
  /**
   * Every `data-testid` / `testId` the Playwright suites assert on must still
   * exist in `src`. This exists because the migration silently dropped
   * `legal-readiness` (the `<section>` wrapper became `AdminFormSection`), which
   * only CI's Docker-backed e2e job could catch. Catching it here costs a grep.
   *
   * Both spellings are scanned: plain `data-testid="x"` in JSX and `testId: "x"`
   * in the surface props (`AdminTabNav`, `AdminFilterBar`, `AdminStatCard`).
   * Template-generated ids (`sessions-tab-${id}`, `config-tier-${tier}`) are
   * matched by their static prefix.
   */
  const SRC_FILES = walk(path.join(ROOT, "src"));

  /**
   * Returns `{ exact, prefixes }` for every selector the source renders.
   * `prefixes` holds the static part of a template id (`sessions-tab-` from
   * `sessions-tab-${tab.id}`), so an e2e literal like `sessions-tab-upcoming`
   * is satisfied without pretending the whole string appears in the source.
   */
  function selectorsInSource(files: string[]): { exact: Set<string>; prefixes: string[] } {
    // `data-testid="x"` (JSX attribute) or `testId="x"` / `testId: "x"` (surface prop).
    const pattern = /(?:data-testid|testId)[=:]\s*\{?\s*([\s\S]*?)(?:\}\s*\n|\n|$)/g;
    const exact = new Set<string>();
    const prefixes: string[] = [];
    for (const file of files) {
      for (const match of fs.readFileSync(file, "utf8").matchAll(pattern)) {
        const raw = (match[1] ?? "").trim().replace(/\s+/g, " ");
        if (!raw || raw.startsWith("{")) continue;
        const literal = raw.match(/^["']([^"'`]+)["']/);
        if (literal?.[1]) {
          exact.add(literal[1]);
          continue;
        }
        const template = raw.match(/^`([^`]*)`/);
        if (template?.[1] !== undefined) {
          const body = template[1];
          if (body.includes("${")) {
            const head = body.slice(0, body.indexOf("${"));
            if (head) prefixes.push(head);
            else prefixes.push(""); // fully dynamic id: no static prefix to match
          } else if (body) {
            exact.add(body);
          }
        }
      }
    }
    return { exact, prefixes };
  }

  function selectorsInE2E(): string[] {
    const dir = path.join(ROOT, "tests/e2e");
    const found = new Set<string>();
    const files: string[] = [];
    const walkE2E = (d: string) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) walkE2E(full);
        else if (entry.name.endsWith(".ts")) files.push(full);
      }
    };
    walkE2E(dir);
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      for (const match of source.matchAll(/getByTestId\(\s*["'`]([^"'`]+)["'`]/g)) {
        if (match[1]) found.add(match[1]);
      }
      for (const match of source.matchAll(/data-testid="([^"]+)"/g)) {
        if (match[1]) found.add(match[1]);
      }
      for (const match of source.matchAll(/data-testid=\\(["'])([^"']+)\\1/g)) {
        if (match[2]) found.add(match[2]);
      }
    }
    return [...found].sort();
  }

  it("still renders every test id the e2e suites assert on", () => {
    const { exact, prefixes } = selectorsInSource(SRC_FILES);
    const missing = selectorsInE2E().filter((id) => {
      if (exact.has(id)) return false;
      // A fully dynamic id (`` `item-${x}` `` with no static head) can't be checked.
      if (prefixes.some((prefix) => prefix === "" || id.startsWith(prefix))) return false;
      return true;
    });
    expect(
      missing,
      `e2e suites assert these test ids but no source renders them:\n${missing.join("\n")}`,
    ).toEqual([]);
  });

  it("still renders every test id the e2e suites assert on", () => {
    const { exact, prefixes } = selectorsInSource(SRC_FILES);
    const missing = selectorsInE2E().filter(
      (id) => !exact.has(id) && !prefixes.some((prefix) => id.startsWith(prefix)),
    );
    expect(
      missing,
      `e2e suites assert these test ids but no source renders them:\n${missing.join("\n")}`,
    ).toEqual([]);
  });

  it("renders data-testid on the surfaces that forward it", () => {
    // A surface that forgets `...rest` accepts `data-testid` (TS does not check
    // hyphenated JSX attributes) and silently drops it, so the page renders but
    // the e2e locator misses. Asserted by rendering, not by grepping source:
    // AdminStatGrid lost `llm-spend-windows` this way, and AdminFormSection lost
    // `data-source` on every settings row.
    const cases: Array<[string, React.ReactElement]> = [
      [
        "AdminStatGrid",
        createElement(AdminStatGrid, {
          "data-testid": "grid-probe",
          children: createElement("span", null, "x"),
        }),
      ],
      [
        "AdminFormSection",
        createElement(AdminFormSection, {
          "data-testid": "section-probe",
          "data-source": "env",
          title: "T",
          children: createElement("span", null, "x"),
        }),
      ],
    ];

    const missing: string[] = [];
    for (const [name, element] of cases) {
      const html = renderToStaticMarkup(element);
      const expected = name === "AdminStatGrid" ? "grid-probe" : "section-probe";
      if (!html.includes(`data-testid="${expected}"`)) {
        missing.push(`${name}: data-testid not rendered`);
      }
    }
    expect(missing, missing.join("\n")).toEqual([]);

    // `data-source` specifically: the settings surface reports where a value came
    // from, and `admin-configuration.spec.ts` asserts on it.
    const section = renderToStaticMarkup(
      createElement(AdminFormSection, {
        "data-source": "database",
        title: "T",
        children: createElement("span", null, "x"),
      }),
    );
    expect(section).toContain('data-source="database"');
  });

  it("keeps the required marker out of the accessible label text", () => {
    // `getByLabel("Title", { exact: true })` matches on the label's textContent,
    // and Playwright's accessible-name computation ignores `aria-hidden`. A
    // literal "*" inside <label> therefore turned every exact-label lookup on a
    // required field into zero matches (legal-owner.spec.ts timed out on the
    // section title). The marker is CSS `::before` content instead.
    const html = renderToStaticMarkup(
      createElement(Label, { htmlFor: "x", required: true }, "Title"),
    );
    expect(html).not.toMatch(/>\s*\*\s*</);
    expect(html.replace(/<[^>]*>/g, "").trim()).toBe("Title");
    expect(html).toContain('data-slot="label-required"');
  });

  it("keeps the known migration regression fixed (legal-readiness)", () => {
    // The specific id this migration dropped: the `<section>` wrapper around the
    // readiness panel became `AdminFormSection`, and the id nearly went with it.
    const source = fs.readFileSync(
      path.join(ROOT, "src/components/compliance/readiness-panel.tsx"),
      "utf8",
    );
    expect(source).toContain('data-testid="legal-readiness"');
  });
});

describe("route responsibilities stay in the route (§5.7)", () => {
  const PAGE_FILES = walk(ADMIN_APP).filter(
    (file) => file.endsWith("page.tsx") && !STREAM_A_FILES.has(rel(file)),
  );

  it("keeps the session/authorization decision in every admin page", () => {
    // Three shapes are legitimate and all of them are *route* decisions:
    // - `redirect(` for a capability gate (staff pages);
    // - `notFound()` for an owner-only surface (legal editor);
    // - `getCurrentUser()` + a null guard for the collaborator pages, whose
    //   hard gate is `admin/layout.tsx` — the page still resolves the session
    //   itself rather than trusting anything the shell passes down.
    const unguarded = PAGE_FILES.filter((file) => rel(file) !== "src/app/[locale]/admin/page.tsx")
      .filter((file) => {
        const source = fs.readFileSync(file, "utf8");
        return !/redirect\(|notFound\(|getCurrentUser\(/.test(source);
      })
      .map(rel);
    expect(unguarded).toEqual([]);
  });

  it("does not move a server action call into a surface", () => {
    const violations = [...walk(SURFACES_ADMIN), ...walk(SURFACES_ACCOUNT)]
      .filter((file) => stripComments(fs.readFileSync(file, "utf8")).includes("@/app/actions/"))
      .map(rel);
    expect(violations).toEqual([]);
  });
});
