import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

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
