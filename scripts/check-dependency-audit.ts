/**
 * Audit G-T02: production dependency advisories must block — but a gate that is
 * permanently red teaches everyone to ignore it.
 *
 * This checker makes the difference explicit. `.github/audit-allowlist.json`
 * lists advisories that are *known, owned by an open issue, and scheduled*.
 * Everything else at high or above fails. So:
 *
 *   - a new high advisory → red, immediately;
 *   - an allowlisted one → visible WARN naming its issue, and the entry carries
 *     a `reviewBy` date after which it becomes a failure again.
 *
 * That is deliberately harder to let rot than `continue-on-error: true`, and
 * it is honest about the gap instead of hiding it. CI runs
 * `npm audit --omit=dev --json` and pipes it here.
 *
 *   npm audit --omit=dev --json | npx tsx scripts/check-dependency-audit.ts
 *   npx tsx scripts/check-dependency-audit.ts --report reports/dependency-audit.md
 */
import fs from "node:fs";
import path from "node:path";
import {
  finishChecker,
  hasFlag,
  reportPathFromArgv,
  rootFromArgv,
  type AuditCheck,
} from "./release-audit/types";

interface AllowlistEntry {
  /** npm advisory id, e.g. "GHSA-gpj5-g38j-94v9", or the CWE-style numeric id. */
  advisory: string;
  package: string;
  severity: "high" | "critical" | "moderate";
  /** Tracking issue that owns the upgrade. */
  issue: string;
  /** After this date the allowance expires and the advisory blocks again. */
  reviewBy: string;
  rationale: string;
}

interface NpmAuditVia {
  source?: number;
  name?: string;
  title?: string;
  url?: string;
  severity?: string;
  range?: string;
}

interface NpmAuditReport {
  vulnerabilities?: Record<
    string,
    { severity?: string; via?: (NpmAuditVia | string)[] }
  >;
}

const BLOCKING = new Set(["high", "critical"]);

function advisoryId(via: NpmAuditVia): string | null {
  if (via.url) {
    const match = /GHSA-[a-z0-9-]+/i.exec(via.url);
    if (match) return match[0];
  }
  return via.source ? String(via.source) : null;
}

function readAllowlist(root: string): AllowlistEntry[] {
  const file = path.join(root, ".github", "audit-allowlist.json");
  if (!fs.existsSync(file)) return [];
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { allow?: AllowlistEntry[] };
  return parsed.allow ?? [];
}

function readStdin(): string {
  try {
    return fs.readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function main() {
  const root = rootFromArgv();
  const checks: AuditCheck[] = [];
  const raw = hasFlag("--stdin", process.argv) || !process.stdin.isTTY ? readStdin() : "";

  if (!raw.trim()) {
    checks.push({
      check: "dependency-audit",
      status: "skip",
      severity: "block",
      detail: "no npm audit JSON on stdin — run: npm audit --omit=dev --json | tsx this",
    });
    return finishChecker("Dependency audit", checks);
  }

  let report: NpmAuditReport;
  try {
    report = JSON.parse(raw) as NpmAuditReport;
  } catch {
    checks.push({
      check: "dependency-audit",
      status: "fail",
      severity: "block",
      detail: "stdin was not npm audit JSON",
    });
    return finishChecker("Dependency audit", checks);
  }

  const allow = readAllowlist(root);
  const today = new Date().toISOString().slice(0, 10);
  const seen = new Set<string>();
  let blocked = 0;
  let allowed = 0;

  for (const [pkg, vuln] of Object.entries(report.vulnerabilities ?? {})) {
    for (const via of vuln.via ?? []) {
      if (typeof via === "string") continue; // transitive pointer, not an advisory
      const severity = via.severity ?? vuln.severity ?? "unknown";
      if (!BLOCKING.has(severity)) continue;

      const id = advisoryId(via);
      const key = `${pkg}:${id ?? via.title ?? "unknown"}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const entry = allow.find(
        (candidate) =>
          candidate.package === pkg &&
          (id ? candidate.advisory === id : false) &&
          candidate.reviewBy >= today,
      );

      if (entry) {
        allowed += 1;
        checks.push({
          check: `dependency-audit:${pkg}`,
          status: "warn",
          severity: "warn",
          detail: `${severity} ${id ?? "advisory"} — allowed until ${entry.reviewBy} by ${entry.issue}`,
        });
        continue;
      }

      blocked += 1;
      checks.push({
        check: `dependency-audit:${pkg}`,
        status: "fail",
        severity: "block",
        detail: `${severity} ${id ?? "advisory"} (${via.range ?? "?"}) — ${via.title ?? "no title"}`,
      });
    }
  }

  if (blocked === 0 && allowed === 0) {
    checks.push({
      check: "dependency-audit",
      status: "pass",
      severity: "block",
      detail: "no production advisories at high or above",
    });
  } else if (allowed > 0 && blocked === 0) {
    checks.push({
      check: "dependency-audit:allowlist-horizon",
      status: "pass",
      severity: "warn",
      detail: `${allowed} allowlisted advisor${allowed === 1 ? "y" : "ies"}; none expired`,
    });
  }

  const reportPath = reportPathFromArgv();
  if (reportPath) {
    const lines = [
      "# Dependency audit",
      "",
      `Generated ${new Date().toISOString()} · blocked **${blocked}** · allowlisted **${allowed}**`,
      "",
      "| Package | Status | Detail |",
      "|---|---|---|",
      ...checks.map((check) => `| ${check.check} | ${check.status} | ${check.detail} |`),
      "",
    ];
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, lines.join("\n"));
  }

  finishChecker("Dependency audit", checks);
}

main();
