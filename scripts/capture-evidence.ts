#!/usr/bin/env npx tsx
/**
 * Evidence capture helper (ISS-165, G-EH02).
 *
 * `docs/operations/EVIDENCE.md` requires every captured bundle to open with a
 * provenance header: the exact command, the revision it ran against, the runner,
 * the date, and the exit code. Nothing in the repo wrote one, so `reports/`
 * held 37 bundles with no provenance at all.
 *
 * This helper is the only supported way to add a *new* bundle:
 *
 *   npx tsx scripts/capture-evidence.ts \
 *     --issue ISS-167 --kind LOCAL-EVIDENCE \
 *     --command "npm run test:unit" \
 *     --command "npx vitest run tests/integration/contact-inbox.test.ts"
 *
 * Each `--command` runs in order, its output is streamed AND captured, and the
 * result is appended under its own `## Command` section. The header records the
 * *worst* exit code: a bundle that contains a failure must say so.
 *
 * Rules it enforces rather than documents:
 * - The header is written even when the command fails (`--exit` is real).
 * - Output is ANSI-stripped at capture time, so G-EH01 cannot recur.
 * - Existing bundles are append-only: `--append` adds a section, and the script
 *   refuses to rewrite a file whose header it did not write.
 *
 * Exit code: 1 if any captured command failed, 2 for a usage/safety error.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface ProvenanceHeader {
  command: string;
  revision: string;
  runner: string;
  date: string;
  exit: number;
}

/** ANSI SGR/CSI escapes — the same class the hygiene checker blocks. */
export const ANSI_PATTERN = /\x1b\[[0-9;?]*[a-zA-Z]/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, "");
}

/**
 * `revision` must be reproducible, so a dirty tree is recorded rather than
 * hidden: `abc1234 (+3 dirty)` tells a reader the SHAs alone do not describe
 * the run. This matters most in exactly the case where it is tempting to omit.
 */
export function describeRevision(shortSha: string, dirtyFiles: string[]): string {
  return dirtyFiles.length === 0 ? shortSha : `${shortSha} (+${dirtyFiles.length} dirty)`;
}

/**
 * Detects the runner without asking: a GitHub Actions environment is a
 * `CI run <id>`; a container without `CI` is a `sandbox`; anything else is
 * `local`. `CI_RUNNER` overrides for a self-hosted runner.
 */
export function detectRunner(env: NodeJS.ProcessEnv = process.env): string {
  if (env.CI_RUNNER) return env.CI_RUNNER;
  if (env.GITHUB_RUN_ID) return `CI run ${env.GITHUB_RUN_ID}`;
  if (env.CI) return "CI";
  if (env.SANDBOX === "1" || fs.existsSync("/.dockerenv") || env.E2B_SANDBOX) return "sandbox";
  return "local";
}

/** The five mandatory lines, in the order EVIDENCE.md specifies. */
export function renderProvenanceHeader(header: ProvenanceHeader): string {
  return [
    `# command: ${header.command}`,
    `# revision: ${header.revision}`,
    `# runner: ${header.runner}`,
    `# date: ${header.date}`,
    `# exit: ${header.exit}`,
  ].join("\n");
}

export function renderBundle(options: {
  issue: string;
  kind: string;
  sections: Array<{ command: string; exitCode: number; output: string; date: string }>;
  revision: string;
  runner: string;
}): string {
  const worstExit = options.sections.reduce(
    (worst, section) => Math.max(worst, section.exitCode),
    0,
  );
  const first = options.sections[0];
  const header = renderProvenanceHeader({
    command: options.sections.map((section) => section.command).join(" && "),
    revision: options.revision,
    runner: options.runner,
    date: first?.date ?? new Date().toISOString(),
    exit: worstExit,
  });

  const body = options.sections
    .map((section, index) => {
      const label = options.sections.length > 1 ? `### Command ${index + 1}` : "## Command";
      return [
        "",
        label,
        "",
        `- **command**: \`${section.command}\``,
        `- **date**: ${section.date}`,
        `- **exit**: ${section.exitCode}`,
        "",
        "```text",
        section.output.replace(/\s+$/, ""),
        "```",
      ].join("\n");
    })
    .join("\n");

  return [
    header,
    "",
    `# ${options.issue} — ${options.kind}`,
    "",
    "Capture the least flattering result: failures, skips and infrastructure",
    "errors stay in.",
    body,
    "",
  ].join("\n");
}

function runCommand(command: string): { exitCode: number; output: string } {
  try {
    const stdout = execFileSync("bash", ["-lc", command], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    });
    return { exitCode: 0, output: stdout };
  } catch (error) {
    const failure = error as {
      status?: number;
      stdout?: string | Buffer;
      stderr?: string | Buffer;
    };
    const stdout = String(failure.stdout ?? "");
    const stderr = String(failure.stderr ?? "");
    const combined = [stdout, stderr].filter(Boolean).join("\n");
    return { exitCode: failure.status ?? 1, output: combined || String(error) };
  }
}

function git(args: string[]): string {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

interface CliOptions {
  issue?: string;
  kind?: string;
  commands: string[];
  append: boolean;
  reportRoot: string;
  dryRun: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { commands: [], append: false, reportRoot: "reports", dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    const next = () => {
      index += 1;
      return argv[index] ?? "";
    };
    switch (arg) {
      case "--issue":
        options.issue = next();
        break;
      case "--kind":
        options.kind = next();
        break;
      case "--command":
        options.commands.push(next());
        break;
      case "--append":
        options.append = true;
        break;
      case "--root":
        options.reportRoot = next();
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      default:
        if (arg.startsWith("--")) throw new Error(`unknown flag ${arg}`);
    }
  }
  return options;
}

const BUNDLE_KINDS = ["VERIFICATION", "LOCAL-EVIDENCE", "CI-EVIDENCE", "REVIEW"];

function main(): void {
  let options: CliOptions;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[capture-evidence] ${(error as Error).message}`);
    process.exit(2);
  }

  if (!options.issue || !/^[A-Z]+-\d+$/.test(options.issue)) {
    console.error("[capture-evidence] --issue is required (e.g. ISS-167)");
    process.exit(2);
  }
  if (!options.kind || !BUNDLE_KINDS.includes(options.kind)) {
    console.error(`[capture-evidence] --kind must be one of ${BUNDLE_KINDS.join(", ")}`);
    process.exit(2);
  }
  if (options.commands.length === 0) {
    console.error("[capture-evidence] at least one --command is required");
    process.exit(2);
  }

  const target = path.join(options.reportRoot, `${options.issue}-${options.kind}.md`);
  if (fs.existsSync(target) && !options.append) {
    // Append-only history: a published bundle is never rewritten to look
    // better. A new run gets a new file or an explicit --append section.
    console.error(
      `[capture-evidence] ${target} exists. Published bundles are append-only — ` +
        "use --append to add a dated section, or choose another --kind.",
    );
    process.exit(2);
  }

  const shortSha = git(["rev-parse", "--short", "HEAD"]) || "unknown";
  const dirty = git(["status", "--porcelain"]).split("\n").filter(Boolean);
  const revision = describeRevision(shortSha, dirty);
  const runner = detectRunner();

  const sections = options.commands.map((command) => {
    const result = runCommand(command);
    const date = new Date().toISOString();
    console.log(`[capture-evidence] ${command} -> exit ${result.exitCode}`);
    // Stream so the operator sees the same output the bundle records.
    process.stdout.write(stripAnsi(result.output));
    if (!result.output.endsWith("\n")) process.stdout.write("\n");
    return { command, exitCode: result.exitCode, output: stripAnsi(result.output), date };
  });

  const bundle = renderBundle({
    issue: options.issue,
    kind: options.kind,
    sections,
    revision,
    runner,
  });

  if (options.dryRun) {
    console.log(`[capture-evidence] DRY-RUN — would write ${target}`);
    console.log(bundle);
    process.exit(0);
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (options.append) {
    const existing = fs.readFileSync(target, "utf8");
    if (!existing.startsWith("# command:")) {
      console.error(
        `[capture-evidence] refusing to append to ${target}: it has no provenance header ` +
          "(not written by this helper).",
      );
      process.exit(2);
    }
    const date = new Date().toISOString();
    const addition = sections
      .map((section) =>
        [
          "",
          `## Appended ${date}`,
          "",
          `- **command**: \`${section.command}\``,
          `- **exit**: ${section.exitCode}`,
          "",
          "```text",
          section.output.replace(/\s+$/, ""),
          "```",
        ].join("\n"),
      )
      .join("\n");
    fs.appendFileSync(target, `${addition}\n`, "utf8");
  } else {
    fs.writeFileSync(target, bundle, "utf8");
  }

  const worstExit = sections.reduce((worst, section) => Math.max(worst, section.exitCode), 0);
  console.log(`[capture-evidence] wrote ${target} (exit ${worstExit})`);
  process.exit(worstExit === 0 ? 0 : 1);
}

if (process.argv[1]?.endsWith("capture-evidence.ts")) main();
