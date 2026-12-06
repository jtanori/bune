import fs from "node:fs";
import path from "node:path";
import { finishChecker, hasFlag, rootFromArgv, type AuditCheck } from "./release-audit/types";

/**
 * Audit G-EH01..G-EH04 (ISS-165): committed evidence must be publishable.
 *
 * BLOCK — raw ANSI escapes (unreadable in rendered markdown) and
 *         credential-shaped URLs (a local fixture today, a Neon URL the day
 *         someone captures production).
 * WARN  — a bundle with no provenance header (`# command:` / `# revision:` /
 *         `# runner:` / `# date:` / `# exit:`). The old comment claimed this
 *         was checked while no code did it; G-EH02 stayed open for exactly that
 *         reason.
 * WARN  — a bundle with a `## Review` section that holds no content. Reviewer
 *         commentary is allowed only in that section (see
 *         `docs/operations/EVIDENCE.md`), so an empty one is stale scaffolding.
 *
 * New bundles get their header from `scripts/capture-evidence.ts`. Existing
 * bundles are historical records and are never retro-edited, so the header
 * rules are warnings: `reports/LEGACY-EVIDENCE.md` lists the pre-standard set
 * that is exempt by date.
 */

const ANSI = /\x1b\[[0-9;?]*[a-zA-Z]/;
const CREDENTIAL_URL = /[a-z][a-z0-9+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/i;
/**
 * The repo's own documented local defaults are not secrets: docker-compose
 * defines commerce:commerce on localhost:5433. Everything else is blocked,
 * including any remote host, so a captured Neon URL fails the gate.
 */
const LOCAL_FIXTURE =
  /(?:postgres(?:ql)?|redis):\/\/[^\s/@:]+:[^\s/@]+@(?:localhost|127\.0\.0\.1|db)(?::\d+)?\//gi;
const EVIDENCE_DIRS = ["reports"];
const TEXT_EXT = new Set([".md", ".txt", ".json", ".log", ".csv"]);
const HEADER_FIELDS = ["command", "revision", "runner", "date", "exit"] as const;

/** Files that predate the standard and are exempt from the header rule. */
const LEGACY_ALLOWLIST = "reports/LEGACY-EVIDENCE.md";

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.isFile() && TEXT_EXT.has(path.extname(entry.name)) ? [full] : [];
  });
}

/**
 * Reads the allowlist as a set of repo-relative paths. One path per line, `#`
 * comments allowed. The file itself is never exempt.
 */
export function readLegacyAllowlist(root: string): Set<string> {
  const file = path.join(root, LEGACY_ALLOWLIST);
  if (!fs.existsSync(file)) return new Set();
  return new Set(
    fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line !== LEGACY_ALLOWLIST)
      .map((line) => line.replace(/^\.\//, "")),
  );
}

/** Returns the header fields that are missing from a bundle's first 20 lines. */
export function missingProvenanceFields(text: string): string[] {
  const head = text.split(/\r?\n/).slice(0, 20).join("\n");
  return HEADER_FIELDS.filter((field) => !new RegExp(`^# ${field}:`, "m").test(head));
}

/** True when a `## Review` section exists but has no non-heading content. */
export function isEmptyReviewSection(text: string): boolean {
  const match = /^##\s+Review\s*$([\s\S]*?)(?=^##\s|\Z)/m.exec(text);
  if (!match) return false;
  const body = match[1] ?? "";
  return body.replace(/\s+/g, "") === "";
}

export function scanEvidence(root: string): AuditCheck[] {
  const files = EVIDENCE_DIRS.flatMap((dir) => walk(path.join(root, dir)));
  const allowlist = readLegacyAllowlist(root);

  const ansi: string[] = [];
  const credentials: string[] = [];
  const missingHeader: string[] = [];
  const emptyReview: string[] = [];

  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\/g, "/");
    const text = fs.readFileSync(file, "utf8");
    if (ANSI.test(text)) ansi.push(rel);
    const withoutLocal = text.replace(LOCAL_FIXTURE, "<local-fixture>");
    if (CREDENTIAL_URL.test(withoutLocal)) credentials.push(rel);

    if (rel.endsWith(".md") && rel !== LEGACY_ALLOWLIST && !allowlist.has(rel)) {
      const missing = missingProvenanceFields(text);
      if (missing.length > 0) missingHeader.push(`${rel} (${missing.join(", ")})`);
    }
    if (rel.endsWith(".md") && isEmptyReviewSection(text)) emptyReview.push(rel);
  }

  const legacyCount = allowlist.size;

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
    {
      check: "evidence-provenance-header",
      severity: "warn",
      status: missingHeader.length === 0 ? "pass" : "warn",
      detail:
        missingHeader.length === 0
          ? `every bundle outside the ${legacyCount}-file legacy allowlist carries a provenance header`
          : `${missingHeader.length} bundle(s) without a full header (new bundles: ` +
            `npx tsx scripts/capture-evidence.ts; pre-standard records: ${LEGACY_ALLOWLIST}): ` +
            missingHeader.slice(0, 5).join("; ") +
            (missingHeader.length > 5 ? `; +${missingHeader.length - 5} more` : ""),
    },
    {
      check: "evidence-review-section",
      severity: "warn",
      status: emptyReview.length === 0 ? "pass" : "warn",
      detail:
        emptyReview.length === 0
          ? "no empty review sections"
          : `empty ## Review section in: ${emptyReview.join(", ")}`,
    },
  ];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = hasFlag("--root") ? rootFromArgv() : process.cwd();
  finishChecker("Evidence hygiene", scanEvidence(root));
}
