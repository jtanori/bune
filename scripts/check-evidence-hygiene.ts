import fs from "node:fs";
import path from "node:path";
import {
  finishChecker,
  hasFlag,
  rootFromArgv,
  type AuditCheck,
} from "./release-audit/types";

/**
 * Audit G-EH01..03: committed evidence must be publishable.
 *
 * Fails on raw ANSI escapes (unreadable in rendered markdown) and on
 * credential-shaped URLs (a local fixture today, a Neon URL the day someone
 * captures production). WARN-only for the provenance header reminder.
 */

const ANSI = /\x1b\[[0-9;?]*[a-zA-Z]/;
const CREDENTIAL_URL = /[a-z][a-z0-9+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/i;
/**
 * The repo's own documented local defaults are not secrets: docker-compose
 * defines commerce:commerce on localhost:5433. Everything else is blocked,
 * including any remote host, so a captured Neon URL fails the gate.
 */
const LOCAL_FIXTURE = /(?:postgres(?:ql)?|redis):\/\/[^\s/@:]+:[^\s/@]+@(?:localhost|127\.0\.0\.1|db)(?::\d+)?\//gi;
const EVIDENCE_DIRS = ["reports"];
const TEXT_EXT = new Set([".md", ".txt", ".json", ".log"]);

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.isFile() && TEXT_EXT.has(path.extname(entry.name)) ? [full] : [];
  });
}

export function scanEvidence(root: string): AuditCheck[] {
  const files = EVIDENCE_DIRS.flatMap((dir) => walk(path.join(root, dir)));
  const ansi: string[] = [];
  const credentials: string[] = [];

  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\/g, "/");
    const text = fs.readFileSync(file, "utf8");
    if (ANSI.test(text)) ansi.push(rel);
    const withoutLocal = text.replace(LOCAL_FIXTURE, "<local-fixture>");
    if (CREDENTIAL_URL.test(withoutLocal)) credentials.push(rel);
  }

  return [
    {
      check: "evidence-no-ansi",
      severity: "block",
      status: ansi.length === 0 ? "pass" : "fail",
      detail:
        ansi.length === 0
          ? `${files.length} evidence file(s) clean`
          : `ANSI escapes in: ${ansi.join(", ")} (run scripts/fixes/08-evidence-hygiene.sh)`,
    },
    {
      check: "evidence-no-credentials",
      severity: "block",
      status: credentials.length === 0 ? "pass" : "fail",
      detail:
        credentials.length === 0
          ? "no credential-shaped URLs"
          : `credential-shaped URL in: ${credentials.join(", ")}`,
    },
  ];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = hasFlag("--root") ? rootFromArgv() : process.cwd();
  finishChecker("Evidence hygiene", scanEvidence(root));
}
