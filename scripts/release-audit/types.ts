/**
 * Shared types + report helpers for the production release audit (ISS-118).
 * Pure functions so the severity matrix and report formatting are unit-testable.
 */

import fs from "node:fs";
import path from "node:path";

export type Severity = "block" | "warn";
export type CheckStatus = "pass" | "fail" | "warn" | "skip";

export interface AuditCheck {
  /** Stable check id, e.g. `database-url`. */
  check: string;
  severity: Severity;
  status: CheckStatus;
  detail: string;
}

export function isBlockingFailure(checks: AuditCheck[]): boolean {
  return checks.some((check) => check.severity === "block" && check.status === "fail");
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n+/g, " ").trim();
}

export function renderReportSection(title: string, checks: AuditCheck[]): string {
  const rows = checks
    .map(
      (check) =>
        `| ${escapeCell(check.check)} | ${check.severity} | ${check.status} | ${escapeCell(
          check.detail,
        )} |`,
    )
    .join("\n");

  return `\n## ${title}\n\n| Check | Severity | Status | Detail |\n|---|---|---|---|\n${rows}\n`;
}

export function reportPathFromArgv(argv: string[] = process.argv): string | undefined {
  const index = argv.indexOf("--report");
  return index >= 0 ? argv[index + 1] : undefined;
}

export function rootFromArgv(argv: string[] = process.argv): string {
  const index = argv.indexOf("--root");
  return index >= 0 && argv[index + 1] ? argv[index + 1]! : process.cwd();
}

export function hasFlag(flag: string, argv: string[] = process.argv): boolean {
  return argv.includes(flag);
}

/**
 * Prints every check, appends the markdown section when `--report` is present,
 * and exits 1 if any block-severity check failed. Warnings never fail.
 */
export function finishChecker(title: string, checks: AuditCheck[]): never {
  for (const check of checks) {
    const line = `[${check.status.toUpperCase()}] ${check.check} (${check.severity}): ${check.detail}`;
    if (check.status === "fail") {
      console.error(line);
    } else {
      console.log(line);
    }
  }

  const reportPath = reportPathFromArgv();
  if (reportPath) {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.appendFileSync(reportPath, renderReportSection(title, checks), "utf8");
  }

  const failed = isBlockingFailure(checks);
  console.log(`${title}: ${failed ? "FAILED" : "passed"}`);
  process.exit(failed ? 1 : 0);
}
