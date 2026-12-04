import fs from "node:fs";
import path from "node:path";
import {
  finishChecker,
  hasFlag,
  rootFromArgv,
  type AuditCheck,
} from "./release-audit/types";

const DEBT_FILE = "docs/planning/VERIFICATION-DEBT.md";

function check(status: AuditCheck["status"], detail: string): AuditCheck {
  return { check: "verification-debt", severity: "block", status, detail };
}

/**
 * The debt file's own rule: no open rows before the final release gate.
 *
 * Section-aware: only tables appearing BEFORE a "Resolved"-titled heading are
 * open debt. Everything from that heading onward (the resolved log) is
 * ignored, and a file without an open-debt table at all simply has zero open
 * rows — deleting the intentionally-empty table can no longer make the parser
 * fall through to the resolved log and false-fail the release.
 */
export function checkVerificationDebt(markdown: string): AuditCheck {
  const lines = markdown.split(/\r?\n/);
  const rows: string[] = [];
  let inTable = false;
  let headerSkipped = false;
  let inResolvedSection = false;

  for (const line of lines) {
    const trimmed = line.trim();

    // Headings switch sections and end any in-progress table.
    if (/^#{1,6}\s/.test(trimmed)) {
      inTable = false;
      headerSkipped = false;
      inResolvedSection = /^#{1,6}\s*Resolved\b/i.test(trimmed);
      continue;
    }

    if (inResolvedSection) continue;

    if (!trimmed.startsWith("|")) {
      if (inTable) break;
      continue;
    }
    if (!inTable) {
      inTable = true;
      continue;
    }
    if (!headerSkipped) {
      headerSkipped = true;
      continue;
    }
    if (/^\|[\s:|-]+\|$/.test(trimmed)) continue;
    rows.push(trimmed);
  }

  if (rows.length === 0) {
    return check("pass", "No open verification-debt rows");
  }

  const names = rows
    .map((row) => row.split("|")[1]?.trim() ?? row)
    .filter(Boolean)
    .slice(0, 4);
  return check(
    "fail",
    `${rows.length} open verification-debt row(s): ${names.join("; ")}${
      rows.length > names.length ? "; …" : ""
    }`
  );
}

export function runVerificationDebtCheck(root: string): AuditCheck {
  const file = path.join(root, DEBT_FILE);
  if (!fs.existsSync(file)) {
    return check("fail", `${DEBT_FILE} is missing`);
  }
  return checkVerificationDebt(fs.readFileSync(file, "utf8"));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = hasFlag("--root") ? rootFromArgv() : process.cwd();
  finishChecker("Verification debt", [runVerificationDebtCheck(root)]);
}
