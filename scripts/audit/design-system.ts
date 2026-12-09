#!/usr/bin/env npx tsx
/**
 * Design-system static audit — ISS-207 / #113.
 *
 * Scans component and route sources for the rules that cannot be enforced by
 * TypeScript alone:
 *   - palette colour utilities
 *   - raw interactive elements in route files
 *   - `dark:` variants
 *   - themeable inline styles
 *   - surface/page size over the 250/400 line budget
 *
 * Existing migration debt is recorded in a dated, count-bounded allowlist
 * (`design-system-allowlist.json`). New violations, or growth past an allowed
 * count, fail `--error`. Token completeness/contrast, catalog freshness, and
 * slot usage stay with their existing tests/gates; this script reports that
 * delegation rather than duplicating them.
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";

export type Rule = "palette" | "raw-element" | "dark" | "inline-style" | "surface-size";
export type Mode = "warn" | "error";

export interface AllowlistEntry {
  file: string;
  rule: Rule;
  /** Maximum allowed occurrences for the rule. */
  max: number;
  /** For surface-size, maximum allowed line count. */
  maxLines?: number;
  reason: string;
  reviewedAt: string;
  expires?: string;
}

export interface Finding {
  file: string;
  rule: Rule;
  count: number;
  lines: number[];
  detail: string;
  severity: "error" | "warning";
  allowlisted: boolean;
}

const ROOT = resolve(__dirname, "../..");
const REPORT = resolve(ROOT, "reports/design-system-audit.md");
const ALLOWLIST = resolve(ROOT, "scripts/audit/design-system-allowlist.json");

const PALETTE =
  /\b(?:bg|text|border|ring|divide|outline|from|to|via|fill|stroke|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:\d{2,3})\b/g;
const RAW_ELEMENT = /<(button|input|select|textarea|table|dialog)\b/g;
const INLINE_STYLE = /style=\{\{/g;
const DARK = /\bdark:/g;

export function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
}

/** Count rule matches and their 1-based lines in one source string. */
export function scanText(rule: Rule, source: string): { count: number; lines: number[] } {
  if (rule === "surface-size") return { count: 0, lines: [] };
  const regex = rule === "palette" ? PALETTE : rule === "raw-element" ? RAW_ELEMENT : rule === "dark" ? DARK : INLINE_STYLE;
  const lines = stripComments(source)
    .split("\n")
    .flatMap((line, index) => {
      const matches = [...line.matchAll(new RegExp(regex.source, "g"))];
      return matches.map(() => index + 1);
    });
  return { count: lines.length, lines };
}

export function isAllowlisted(
  entry: AllowlistEntry | undefined,
  count: number,
  lines = 0,
  today = new Date().toISOString().slice(0, 10),
): boolean {
  if (!entry) return false;
  if (entry.expires && entry.expires < today) return false;
  if (entry.rule === "surface-size") return lines <= (entry.maxLines ?? 0);
  return count <= entry.max;
}

function walk(dir: string, out: string[] = []): string[] {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

function rel(file: string): string {
  return relative(ROOT, file).split(sep).join("/");
}

function loadAllowlist(): AllowlistEntry[] {
  try {
    return JSON.parse(readFileSync(ALLOWLIST, "utf8")) as AllowlistEntry[];
  } catch {
    return [];
  }
}

function ruleFindings(files: string[], rule: Rule, allowlist: AllowlistEntry[]): Finding[] {
  return files.flatMap((file) => {
    const source = readFileSync(file, "utf8");
    const path = rel(file);
    if (rule === "surface-size") {
      const lines = source.split("\n").length;
      if (lines <= 250) return [];
      const entry = allowlist.find((item) => item.file === path && item.rule === rule);
      const allowed = isAllowlisted(entry, 1, lines);
      return [{
        file: path,
        rule,
        count: 1,
        lines: [lines],
        detail: `${lines} lines (warn >250, error >400)`,
        severity: lines > 400 ? "error" : "warning",
        allowlisted: allowed,
      } as Finding];
    }
    const match = scanText(rule, source);
    if (match.count === 0) return [];
    const entry = allowlist.find((item) => item.file === path && item.rule === rule);
    return [{
      file: path,
      rule,
      count: match.count,
      lines: match.lines,
      detail: `${match.count} occurrence(s)`,
      severity: "error",
      allowlisted: isAllowlisted(entry, match.count),
    } as Finding];
  });
}

function writeReport(mode: Mode, findings: Finding[]): void {
  const byRule = new Map<Rule, Finding[]>();
  for (const finding of findings) {
    byRule.set(finding.rule, [...(byRule.get(finding.rule) ?? []), finding]);
  }
  const lines = [
    "# Design-system static audit",
    "",
    `Mode: **${mode}** · Generated: ${new Date().toISOString()}`,
    "",
    "Token completeness/contrast, catalog freshness, and slot usage are enforced by",
    "`tests/unit/design-tokens.test.ts`, `tests/unit/component-catalog.test.ts`,",
    "`tests/unit/storefront-slot-usage.test.ts`, `npm run catalog:check`, and `npm run theme:check`.",
    "",
    "## Summary",
    "",
    "| Rule | Findings | Allowlisted | New |",
    "|---|---:|---:|---:|",
  ];
  for (const [rule, list] of byRule) {
    const allowed = list.filter((finding) => finding.allowlisted).length;
    lines.push(`| ${rule} | ${list.length} | ${allowed} | ${list.length - allowed} |`);
  }
  lines.push("", "## Findings", "", "| File | Rule | Detail | Severity | Allowlisted |", "|---|---|---|---|---|");
  for (const finding of findings) {
    lines.push(
      `| \`${finding.file}\` | ${finding.rule} | ${finding.detail} | ${finding.severity} | ${finding.allowlisted ? "yes" : "no"} |`,
    );
  }
  lines.push(
    "",
    "Allowlists are count-bounded and dated. An expired entry is treated as absent.",
    `Source: \`${rel(ALLOWLIST)}\`.`,
    "",
  );
  mkdirSync(resolve(ROOT, "reports"), { recursive: true });
  writeFileSync(REPORT, lines.join("\n"));
}

function writeBaseline(findings: Finding[]): void {
  const entries = findings
    .filter((finding) => !finding.allowlisted)
    .map((finding) => ({
      file: finding.file,
      rule: finding.rule,
      max: finding.rule === "surface-size" ? 1 : finding.count,
      ...(finding.rule === "surface-size" ? { maxLines: finding.lines[0] } : {}),
      reason: "Legacy migration baseline; fix under the owning surface issue.",
      reviewedAt: "2026-12-09",
      expires: "2027-03-31",
    }));
  writeFileSync(ALLOWLIST, `${JSON.stringify(entries, null, 2)}\n`);
  console.log(`[design-system] wrote ${entries.length} baseline allowlist entries`);
}

function main(): void {
  const mode: Mode = process.argv.includes("--error") ? "error" : "warn";
  const json = process.argv.includes("--json");
  const allowlist = loadAllowlist();
  const componentFiles = walk(resolve(ROOT, "src/components"));
  const appFiles = walk(resolve(ROOT, "src/app"));
  const allFiles = [...componentFiles, ...appFiles];
  const findings = [
    ...ruleFindings(allFiles, "palette", allowlist),
    ...ruleFindings(allFiles, "dark", allowlist),
    ...ruleFindings(allFiles, "inline-style", allowlist),
    ...ruleFindings(appFiles, "raw-element", allowlist),
    ...ruleFindings(
      allFiles.filter((file) => basename(file) === "page.tsx" || rel(file).startsWith("src/components/surfaces/")),
      "surface-size",
      allowlist,
    ),
  ];

  if (process.argv.includes("--write-baseline")) {
    writeBaseline(findings);
    return;
  }

  writeReport(mode, findings);
  const newErrors = findings.filter((finding) => finding.severity === "error" && !finding.allowlisted);
  const warnings = findings.filter((finding) => finding.severity === "warning" && !finding.allowlisted);

  if (json) {
    console.log(JSON.stringify({ mode, findings, newErrors: newErrors.length, warnings: warnings.length }, null, 2));
  } else {
    const byRule = new Map<Rule, number>();
    for (const finding of findings) byRule.set(finding.rule, (byRule.get(finding.rule) ?? 0) + 1);
    for (const [rule, count] of byRule) console.log(`[design-system] ${rule}: ${count} finding(s)`);
    console.log(
      `[design-system] mode=${mode} newErrors=${newErrors.length} warnings=${warnings.length} report=${rel(REPORT)}`,
    );
  }

  if (mode === "error" && newErrors.length > 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(__filename)) main();
