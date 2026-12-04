import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  finishChecker,
  hasFlag,
  rootFromArgv,
  type AuditCheck,
} from "./release-audit/types";

export interface SourceFile {
  path: string;
  content: string;
}

const LOG_CALL = /console\.(?:log|error|warn|info|debug)\s*\(/;
const SECRET_WORD =
  /(secret|password|passwd|api[_-]?key|apikey|token|totp|credential|authorization|database_url|db_url|_dsn\b|connection_string)/i;
const OPENAI_ENV = /process\.env\.OPENAI_[A-Z0-9_]+/;
const LOCAL_URL = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::|\/)/i;
const LLM_CONFIG_PATH = "src/modules/ai-deliverables/llm-config.ts";

function check(
  id: string,
  status: AuditCheck["status"],
  detail: string
): AuditCheck {
  return { check: id, severity: "block", status, detail };
}

function normalize(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

function countParens(line: string): number {
  let depth = 0;
  for (const char of line) {
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
  }
  return depth;
}

/** Log-hygiene: console output must never include a secret-ish variable. */
export function scanLogHygiene(files: SourceFile[]): AuditCheck {
  const violations: string[] = [];

  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    lines.forEach((line, index) => {
      if (!LOG_CALL.test(line)) return;
      // Multi-line calls: extend the window until parentheses balance (max
      // five lines total) so a secret-ish word on a continuation line is
      // still caught (review finding F13).
      let windowText = line;
      let depth = countParens(line);
      let cursor = index;
      while (depth > 0 && cursor - index < 4) {
        cursor += 1;
        const next = lines[cursor];
        if (next === undefined) break;
        windowText += `\n${next}`;
        depth += countParens(next);
      }
      if (SECRET_WORD.test(windowText)) {
        violations.push(`${normalize(file.path)}:${index + 1}`);
      }
    });
  }

  return violations.length === 0
    ? check("log-hygiene", "pass", "No console output references secrets")
    : check(
        "log-hygiene",
        "fail",
        `Possible secret logging at ${violations.slice(0, 6).join(", ")}${
          violations.length > 6 ? ` (+${violations.length - 6} more)` : ""
        }`
      );
}

/** ISS-108 boundary: OPENAI_* env vars may only be read by llm-config. */
export function scanOpenAiBoundary(files: SourceFile[]): AuditCheck {
  const violations: string[] = [];

  for (const file of files) {
    if (normalize(file.path) === LLM_CONFIG_PATH) continue;
    const lines = file.content.split(/\r?\n/);
    lines.forEach((line, index) => {
      if (OPENAI_ENV.test(line)) {
        violations.push(`${normalize(file.path)}:${index + 1}`);
      }
    });
  }

  return violations.length === 0
    ? check("openai-boundary", "pass", "OPENAI_* env access stays in llm-config.ts")
    : check(
        "openai-boundary",
        "fail",
        `OPENAI_* env access outside llm-config.ts: ${violations.join(", ")}`
      );
}

/** No committed credential/environment files. `.env.example` remains allowed. */
export function scanCommittedCredentials(trackedFiles: string[]): AuditCheck {
  const violations = trackedFiles.filter((file) => {
    const base = path.basename(normalize(file));
    if (base === ".env.example" || /\.example$/.test(base)) return false;
    if (base === ".env" || /^\.env(\..+)?\.local$/.test(base)) return true;
    if (/^\.env\.(production|development|staging|test)$/.test(base)) return true;
    if (/\.(pem|key|p12|pfx)$/i.test(base)) return true;
    if (/^(id_rsa|id_ed25519|credentials\.json)$/i.test(base)) return true;
    return false;
  });

  return violations.length === 0
    ? check("committed-credentials", "pass", "No credential files are tracked")
    : check(
        "committed-credentials",
        "fail",
        `Tracked credential files: ${violations.slice(0, 8).join(", ")}`
      );
}

/**
 * Strip comments before scanning, without touching URLs: a double slash
 * preceded by a colon belongs to an http(s) literal and must survive; any
 * other double-slash or block comment is removed. Fixes the trailing-comment
 * false positive (review finding F13).
 */
function stripComments(line: string): string {
  return line.replace(/\/\*.*?\*\//g, "").replace(/(^|[^:/])\/\/.*$/, "$1");
}

/** Production config must not hardcode localhost/127.0.0.1 service URLs. */
export function scanLocalhostConfig(files: SourceFile[]): AuditCheck {
  const violations: string[] = [];

  for (const file of files) {
    if (!normalize(file.path).startsWith("src/config/")) continue;
    const lines = file.content.split(/\r?\n/);
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;
      if (LOCAL_URL.test(stripComments(line))) {
        violations.push(`${normalize(file.path)}:${index + 1}`);
      }
    });
  }

  return violations.length === 0
    ? check("localhost-config", "pass", "No localhost service URLs in src/config")
    : check(
        "localhost-config",
        "fail",
        `Localhost URLs in src/config: ${violations.join(", ")}`
      );
}

function readSourceFiles(root: string): SourceFile[] {
  const srcDir = path.join(root, "src");
  if (!fs.existsSync(srcDir)) return [];
  const files: SourceFile[] = [];

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        files.push({
          path: normalize(path.relative(root, full)),
          content: fs.readFileSync(full, "utf8"),
        });
      }
    }
  };

  walk(srcDir);
  return files;
}

function readTrackedFiles(root: string): string[] {
  try {
    return execFileSync("git", ["-C", root, "ls-files"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split(/\r?\n/)
      .filter(Boolean);
  } catch {
    // Fixture roots are not git repos: fall back to a shallow recursive listing.
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else files.push(normalize(path.relative(root, full)));
      }
    };
    if (fs.existsSync(root)) walk(root);
    return files;
  }
}

export function runSecuritySmoke(root: string): AuditCheck[] {
  const sourceFiles = readSourceFiles(root);
  const configFiles = sourceFiles.filter((file) =>
    normalize(file.path).startsWith("src/config/")
  );

  return [
    scanLogHygiene(sourceFiles),
    scanOpenAiBoundary(sourceFiles),
    scanCommittedCredentials(readTrackedFiles(root)),
    scanLocalhostConfig(configFiles),
  ];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = hasFlag("--root") ? rootFromArgv() : process.cwd();
  finishChecker("Security smoke", runSecuritySmoke(root));
}
