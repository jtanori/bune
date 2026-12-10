#!/usr/bin/env npx tsx
/**
 * ISS-129: validate `.env.production` and promote it to the two production
 * stores without ever printing a value.
 *
 *   npm run env:check        -- --file .env.production
 *   npm run env:push:vercel  -- --file .env.production
 *   npm run env:push:github  -- --file .env.production
 *   npm run env:push:all     -- --file .env.production --apply
 *
 * Dry-run is the default. Writes require `--apply`; existing keys are skipped
 * unless `--force` is also passed.
 */
import fs from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import {
  ENV_MANIFEST,
  GITHUB_ENVIRONMENT,
  githubNames,
  isGithubVariable,
  validateManifest,
  vercelName,
  type EnvEntry,
} from "./env-manifest";
import { isNeonDatabaseUrl, isPooledDatabaseUrl } from "../../src/infrastructure/db/urls";

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested in tests/unit/push-env.test.ts)
// ---------------------------------------------------------------------------

export interface ParsedEnv {
  values: Record<string, string>;
  errors: string[];
}

/**
 * Match `@next/env` (dotenv) value handling without truncating a `#` that is
 * part of a token: quoted values may be followed by a comment, and an unquoted
 * ` #` starts an inline comment. `a#b` stays `a#b` so secrets/URLs are intact.
 */
function parseEnvValue(raw: string): { value: string } | { error: string } {
  const trimmed = raw.trim();
  const quote = trimmed[0];
  if (quote !== '"' && quote !== "'") {
    return { value: trimmed.replace(/\s+#.*$/, "").trim() };
  }

  let closing = -1;
  for (let position = 1; position < trimmed.length; position += 1) {
    if (quote === '"' && trimmed[position] === "\\") {
      const next = trimmed[position + 1];
      if (next === '"' || next === "\\") {
        position += 1;
        continue;
      }
    }
    if (trimmed[position] === quote) {
      closing = position;
      break;
    }
  }
  if (closing === -1) {
    return { error: `unterminated ${quote === '"' ? "double" : "single"} quote` };
  }

  const trailing = trimmed.slice(closing + 1).trim();
  if (trailing && !trailing.startsWith("#")) {
    return { error: "unexpected characters after closing quote" };
  }

  const quoted = trimmed.slice(1, closing);
  return {
    value: quote === '"' ? quoted.replace(/\\n/g, "\n").replace(/\\r/g, "\r") : quoted,
  };
}

/** Parse dotenv-style content. Never logs a value. */
export function parseEnvFile(content: string): ParsedEnv {
  const values: Record<string, string> = {};
  const errors: string[] = [];

  content.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) return;

    const assignment = line.replace(/^export\s+/, "");
    const equals = assignment.indexOf("=");
    if (equals <= 0) {
      errors.push(`line ${index + 1}: malformed assignment`);
      return;
    }

    const key = assignment.slice(0, equals).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      errors.push(`line ${index + 1}: invalid key`);
      return;
    }

    const parsedValue = parseEnvValue(assignment.slice(equals + 1));
    if ("error" in parsedValue) {
      errors.push(`line ${index + 1}: ${parsedValue.error}`);
      return;
    }
    const value = parsedValue.value;

    if (Object.hasOwn(values, key)) {
      errors.push(`duplicate key: ${key}`);
      return;
    }
    values[key] = value;
  });

  return { values, errors };
}

const LOCAL_PATTERN = /(?:^|[/:@])(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?:[/:]|$)/i;
const S3_DEV_VALUES = new Set(["commerce", "commerce-dev"]);
const DEV_WEBHOOKS = new Set([
  "whsec_default_dev_secret",
  "whsec_test_ci_secret",
  "whsec_conekta_ci_secret",
  "whsec_test",
  "test",
  "key_default_dev_secret",
]);

export function isLocalValue(value: string): boolean {
  return LOCAL_PATTERN.test(value.trim());
}

export function isPlaceholderValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    /^(your|replace-with|changeme|change-me|todo|tbd)\b/.test(normalized) ||
    /^<[^<>]*>$/.test(normalized) ||
    /example\.(com|org|net)/.test(normalized)
  );
}

/** Reasons only; the value itself is never returned. */
export function devValueProblems(entry: EnvEntry, value: string): string[] {
  if (!value) return [];
  const problems: string[] = [];

  if (isLocalValue(value)) problems.push("points at localhost");
  if (isPlaceholderValue(value)) problems.push("looks like a placeholder");
  if (entry.source === "S3_ACCESS_KEY_ID" || entry.source === "S3_SECRET_ACCESS_KEY") {
    if (S3_DEV_VALUES.has(value)) problems.push("uses the local S3 dev default");
  }
  if (entry.source.endsWith("WEBHOOK_SECRET") && DEV_WEBHOOKS.has(value)) {
    problems.push("uses a CI/dev webhook secret");
  }
  if (
    (entry.source === "APP_URL" || entry.source === "NEXT_PUBLIC_APP_URL") &&
    !value.startsWith("https://")
  ) {
    problems.push("must use https");
  }
  if (entry.source === "DATABASE_URL" || entry.source === "DATABASE_URL_UNPOOLED") {
    if (!/^postgres(ql)?:\/\//i.test(value)) {
      problems.push("must be a postgres:// or postgresql:// URL");
    } else if (entry.source === "DATABASE_URL_UNPOOLED" && isPooledDatabaseUrl(value)) {
      problems.push("must be the direct (non-pooled) Neon endpoint");
    } else if (
      entry.source === "DATABASE_URL" &&
      isNeonDatabaseUrl(value) &&
      !isPooledDatabaseUrl(value)
    ) {
      problems.push("must be the pooled Neon runtime endpoint");
    }
  }
  return problems;
}

export type PushTarget = "vercel" | "github-secret" | "github-variable";
export type PushAction = "create" | "update" | "skip";

export interface PlannedKey {
  source: string;
  target: PushTarget;
  remoteName: string;
  /** Internal only. `formatPlan` must never include it. */
  value: string;
  exists: boolean;
  action: PushAction;
  reason?: "temporary" | "empty" | "not-selected" | "no-force" | "never";
}

export interface PushPlan {
  entries: PlannedKey[];
  errors: string[];
  missing: string[];
  invalid: Array<{ source: string; problems: string[] }>;
}

export interface ExistingKeys {
  vercel: Set<string>;
  githubSecrets: Set<string>;
  githubVariables: Set<string>;
}

export interface PlanOptions {
  target: "vercel" | "github" | "all";
  only?: ReadonlySet<string>;
  skip?: ReadonlySet<string>;
  includeTemp?: boolean;
  force?: boolean;
  existing?: ExistingKeys;
}

const EMPTY_EXISTING: ExistingKeys = {
  vercel: new Set(),
  githubSecrets: new Set(),
  githubVariables: new Set(),
};

function selected(entry: EnvEntry, options: PlanOptions): boolean {
  if (options.only && options.only.size > 0 && !options.only.has(entry.source)) return false;
  if (options.skip?.has(entry.source)) return false;
  return true;
}

function targetKinds(entry: EnvEntry, target: PlanOptions["target"]): PushTarget[] {
  const kinds: PushTarget[] = [];
  if (
    (target === "vercel" || target === "all") &&
    (entry.targets === "vercel" || entry.targets === "both")
  ) {
    kinds.push("vercel");
  }
  if (target === "github" || target === "all") {
    if (entry.targets === "github" || entry.targets === "both") {
      kinds.push(isGithubVariable(entry) ? "github-variable" : "github-secret");
    }
  }
  return kinds;
}

/** A known `--only` key can still be unplannable: never-pushed, wrong target, or
 * temporary without `--include-temp`. Without this, the CLI exits 0 with no
 * planned rows and looks successful. */
function selectionProblems(options: PlanOptions, entries: readonly EnvEntry[]): string[] {
  const problems: string[] = [];
  for (const name of options.only ?? []) {
    const entry = entries.find((candidate) => candidate.source === name);
    if (!entry) continue; // reported as unknown --only by validateInputs
    if (entry.targets === "never") {
      problems.push(`--only ${name}: never pushed by this tool`);
      continue;
    }
    if (targetKinds(entry, options.target).length === 0) {
      problems.push(`--only ${name}: not selected by --target ${options.target}`);
      continue;
    }
    if (entry.temporary && !options.includeTemp) {
      problems.push(`--only ${name}: temporary key requires --include-temp`);
    }
  }
  return problems;
}

/** Validate selection + required/dev values. Runs before any remote read or write. */
export function validateInputs(
  values: Record<string, string>,
  options: PlanOptions,
  entries: readonly EnvEntry[] = ENV_MANIFEST,
): Pick<PushPlan, "errors" | "missing" | "invalid"> {
  const errors: string[] = [];
  const missing: string[] = [];
  const invalid: Array<{ source: string; problems: string[] }> = [];

  errors.push(...validateManifest(entries));

  for (const name of options.only ?? []) {
    if (!entries.some((entry) => entry.source === name)) errors.push(`unknown --only key: ${name}`);
  }
  for (const name of options.skip ?? []) {
    if (!entries.some((entry) => entry.source === name)) errors.push(`unknown --skip key: ${name}`);
  }
  errors.push(...selectionProblems(options, entries));

  for (const entry of entries) {
    if (entry.targets === "never" || !selected(entry, options)) continue;
    const kinds = targetKinds(entry, options.target);
    if (kinds.length === 0) continue;
    if (entry.temporary && !options.includeTemp) continue;

    const value = values[entry.source] ?? "";
    if (!value) {
      if (entry.required) missing.push(entry.source);
      continue;
    }
    const problems = devValueProblems(entry, value);
    if (problems.length > 0) invalid.push({ source: entry.source, problems });
  }

  return { errors, missing, invalid };
}

export function planPush(
  values: Record<string, string>,
  options: PlanOptions,
  entries: readonly EnvEntry[] = ENV_MANIFEST,
): PushPlan {
  const validation = validateInputs(values, options, entries);
  const existing = options.existing ?? EMPTY_EXISTING;
  const planned: PlannedKey[] = [];

  for (const entry of entries) {
    if (entry.targets === "never") continue;
    const kinds = targetKinds(entry, options.target);
    if (kinds.length === 0) continue;
    const value = values[entry.source] ?? "";

    if (!selected(entry, options)) {
      continue;
    }
    if (entry.temporary && !options.includeTemp) {
      for (const kind of kinds) {
        for (const name of kind === "vercel" ? [vercelName(entry)] : githubNames(entry)) {
          planned.push({
            source: entry.source,
            target: kind,
            remoteName: name,
            value,
            exists: false,
            action: "skip",
            reason: "temporary",
          });
        }
      }
      continue;
    }
    if (!value) {
      for (const kind of kinds) {
        for (const name of kind === "vercel" ? [vercelName(entry)] : githubNames(entry)) {
          planned.push({
            source: entry.source,
            target: kind,
            remoteName: name,
            value,
            exists: false,
            action: "skip",
            reason: "empty",
          });
        }
      }
      continue;
    }
    if (validation.invalid.some((item) => item.source === entry.source)) {
      continue;
    }

    for (const kind of kinds) {
      for (const name of kind === "vercel" ? [vercelName(entry)] : githubNames(entry)) {
        const exists =
          kind === "vercel"
            ? existing.vercel.has(name)
            : kind === "github-variable"
              ? existing.githubVariables.has(name)
              : existing.githubSecrets.has(name);
        const action: PushAction = exists ? (options.force ? "update" : "skip") : "create";
        planned.push({
          source: entry.source,
          target: kind,
          remoteName: name,
          value,
          exists,
          action,
          reason: exists && !options.force ? "no-force" : undefined,
        });
      }
    }
  }

  return { ...validation, entries: planned };
}

function targetLabel(target: PushTarget): string {
  if (target === "vercel") return "vercel";
  if (target === "github-variable") return "github-variable";
  return "github";
}

/** Key names/actions only. Values must never appear here. */
export function formatPlan(plan: PushPlan, apply: boolean): string[] {
  const lines: string[] = [];
  for (const entry of plan.entries) {
    if (
      entry.reason === "empty" ||
      entry.reason === "temporary" ||
      entry.reason === "not-selected"
    ) {
      continue;
    }
    const verb = apply
      ? entry.action
      : entry.action === "skip"
        ? `skip (${entry.reason})`
        : "would create";
    lines.push(`${entry.source} → ${targetLabel(entry.target)}:${entry.remoteName} (${verb})`);
  }
  for (const item of plan.invalid) {
    lines.push(`${item.source} → invalid (${item.problems.join("; ")})`);
  }
  for (const source of plan.missing) {
    lines.push(`${source} → missing required value`);
  }
  for (const error of plan.errors) {
    lines.push(`error: ${error}`);
  }
  return lines;
}

// ---------------------------------------------------------------------------
// CLI + remote writes
// ---------------------------------------------------------------------------

interface CliOptions extends PlanOptions {
  file: string;
  apply: boolean;
  check: boolean;
  help: boolean;
}

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    file: ".env.production",
    target: "all",
    apply: false,
    check: false,
    includeTemp: false,
    force: false,
    help: false,
  };
  const only = new Set<string>();
  const skip = new Set<string>();

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    const [name, inline] = arg.includes("=") ? arg.split(/=(.*)/s, 2) : [arg, undefined];
    const next = (): string => {
      if (inline !== undefined) return inline;
      const value = argv[index + 1];
      if (value === undefined) throw new Error(`${name} requires a value`);
      index += 1;
      return value;
    };

    switch (name) {
      case "--file":
        options.file = next();
        break;
      case "--target": {
        const target = next();
        if (target !== "vercel" && target !== "github" && target !== "all") {
          throw new Error("--target must be vercel, github, or all");
        }
        options.target = target;
        break;
      }
      case "--only":
        for (const key of next().split(",")) if (key.trim()) only.add(key.trim());
        break;
      case "--skip":
        for (const key of next().split(",")) if (key.trim()) skip.add(key.trim());
        break;
      case "--include-temp":
        options.includeTemp = true;
        break;
      case "--apply":
        options.apply = true;
        break;
      case "--force":
        options.force = true;
        break;
      case "--check":
        options.check = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`unknown argument: ${arg}`);
    }
  }

  if (only.size) options.only = only;
  if (skip.size) options.skip = skip;
  if (options.check && options.apply) throw new Error("--check and --apply are mutually exclusive");
  return options;
}

function usage(): string {
  return [
    "Usage: push-env --file .env.production --target <vercel|github|all> [options]",
    "",
    "  --check         validate only; no remote reads or writes",
    "  --apply         write to Vercel/GitHub (default: dry-run)",
    "  --force         overwrite existing keys instead of skipping them",
    "  --only A,B      only process these source keys",
    "  --skip A,B      never process these source keys",
    "  --include-temp  include temporary keys (owner bootstrap)",
    "  --help          show this message",
    "",
    "Values are never printed. A tracked env file is allowed for --check only.",
  ].join("\n");
}

function isTracked(file: string): boolean {
  try {
    execFileSync("git", ["ls-files", "--error-unmatch", "--", file], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

function requireValue(values: Record<string, string>, key: string): string {
  const value = values[key] || process.env[key] || "";
  if (!value) throw new Error(`${key} is required for this target but is missing`);
  return value;
}

interface VercelEnv {
  id: string;
  type?: string;
}

async function vercelList(
  token: string,
  projectId: string,
  teamId: string | undefined,
): Promise<Map<string, VercelEnv>> {
  const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  const response = await fetch(`https://api.vercel.com/v9/projects/${projectId}/env${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Vercel list failed (HTTP ${response.status})`);
  const payload = (await response.json()) as {
    envs?: Array<{ id: string; key: string; target?: string[]; type?: string }>;
  };
  const existing = new Map<string, VercelEnv>();
  for (const env of payload.envs ?? []) {
    if ((env.target ?? []).includes("production")) {
      existing.set(env.key, { id: env.id, type: env.type });
    }
  }
  return existing;
}

async function vercelWrite(
  method: "POST" | "PATCH",
  token: string,
  projectId: string,
  teamId: string | undefined,
  entry: PlannedKey,
  envId?: string,
): Promise<void> {
  const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  const url =
    method === "POST"
      ? `https://api.vercel.com/v10/projects/${projectId}/env${query}`
      : `https://api.vercel.com/v9/projects/${projectId}/env/${envId}${query}`;
  const body = {
    key: entry.remoteName,
    value: entry.value,
    type: "encrypted",
    target: ["production"],
  };
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Vercel ${method} failed (HTTP ${response.status})`);
}

function gh(args: string[], input?: string): string {
  const result = spawnSync("gh", args, {
    input,
    encoding: "utf8",
    env: { ...process.env, GH_PROMPT_DISABLED: "1" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(`gh ${args[0]} failed (exit ${result.status ?? "unknown"})`);
  }
  return String(result.stdout ?? "");
}

function ghRepo(): string {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  const slug = gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]).trim();
  if (!slug) throw new Error("Could not resolve the GitHub repository");
  return slug;
}

function ghList(args: string[]): Set<string> {
  const output = gh(args).trim();
  if (!output) return new Set();
  const rows = JSON.parse(output) as Array<{ name?: string }>;
  return new Set(rows.flatMap((row) => (row.name ? [row.name] : [])));
}

function ghPreconditions(): { secrets: Set<string>; variables: Set<string> } {
  gh(["auth", "status"]);
  const repo = ghRepo();
  try {
    gh(["api", `repos/${repo}/environments/${GITHUB_ENVIRONMENT}`]);
  } catch {
    throw new Error(
      `GitHub environment '${GITHUB_ENVIRONMENT}' is missing; create it first: gh api --method PUT repos/${repo}/environments/${GITHUB_ENVIRONMENT}`,
    );
  }
  return {
    secrets: ghList(["secret", "list", "--env", GITHUB_ENVIRONMENT, "--json", "name"]),
    variables: ghList(["variable", "list", "--json", "name"]),
  };
}

/** Apply-time safety checks. Names alone cannot verify remote encrypted values. */
export function promotionSafetyProblems(
  values: Record<string, string>,
  options: PlanOptions,
  plan: PushPlan,
): string[] {
  const problems: string[] = [];
  const overrideSelected =
    (!options.only || options.only.has("EMAIL_ALLOW_MAILPIT_IN_PRODUCTION")) &&
    !options.skip?.has("EMAIL_ALLOW_MAILPIT_IN_PRODUCTION");
  if (overrideSelected && !values.EMAIL_ALLOW_MAILPIT_IN_PRODUCTION?.trim()) {
    problems.push(
      "Set EMAIL_ALLOW_MAILPIT_IN_PRODUCTION explicitly to false or true before applying; blank would leave a stale remote override.",
    );
  }
  if (options.target === "all" && plan.entries.some((entry) => entry.reason === "no-force")) {
    problems.push(
      "Existing destinations would be skipped, so cross-store promotion cannot establish consistency. Review the plan and explicitly use --force.",
    );
  }
  return problems;
}

async function ingest(
  options: CliOptions,
  values: Record<string, string>,
): Promise<{ writes: PlannedKey[]; failures: number }> {
  // Validate before any remote read/write, then check every prerequisite.
  const validation = validateInputs(values, options);
  if (validation.errors.length || validation.missing.length || validation.invalid.length) {
    throw new Error("validation failed; no writes were attempted");
  }

  // Refuse a blank safety override before any remote reads or writes.
  const preliminary = planPush(values, options);
  const initialProblems = promotionSafetyProblems(values, options, preliminary);
  if (initialProblems.length) throw new Error(initialProblems.join(" "));
  // Only require credentials for targets that actually have a selected write.
  const needsVercel = preliminary.entries.some(
    (entry) => entry.target === "vercel" && entry.action !== "skip",
  );
  const needsGitHub = preliminary.entries.some(
    (entry) => entry.target !== "vercel" && entry.action !== "skip",
  );

  const token = needsVercel ? requireValue(values, "VERCEL_TOKEN") : "";
  const projectId = needsVercel ? requireValue(values, "VERCEL_PROJECT_ID") : "";
  const teamId = needsVercel ? values.VERCEL_ORG_ID || process.env.VERCEL_ORG_ID : undefined;

  const existing: ExistingKeys = { ...EMPTY_EXISTING };
  let vercelEntries = new Map<string, VercelEnv>();
  if (options.apply && needsVercel) {
    vercelEntries = await vercelList(token, projectId, teamId);
    existing.vercel = new Set(vercelEntries.keys());
  }
  if (options.apply && needsGitHub) {
    const github = ghPreconditions();
    existing.githubSecrets = github.secrets;
    existing.githubVariables = github.variables;
  }

  const plan = planPush(values, { ...options, existing });
  const safetyProblems = promotionSafetyProblems(values, options, plan);
  if (safetyProblems.length) throw new Error(safetyProblems.join(" ") + " No writes attempted.");
  const writes = plan.entries.filter(
    (entry) =>
      entry.reason !== "empty" && entry.reason !== "temporary" && entry.reason !== "not-selected",
  );

  if (writes.length === 0) {
    console.log("nothing to do: no selected value would be pushed");
    return { writes, failures: 0 };
  }

  let failures = 0;
  for (const entry of writes) {
    if (entry.action === "skip") {
      console.log(`${entry.source} → ${targetLabel(entry.target)}:${entry.remoteName} (skipped)`);
      continue;
    }
    try {
      if (entry.target === "vercel") {
        const current = vercelEntries.get(entry.remoteName);
        if (current?.type === "system") {
          throw new Error("system-managed Vercel variable; update it in the integration");
        }
        await vercelWrite(current ? "PATCH" : "POST", token, projectId, teamId, entry, current?.id);
      } else if (entry.target === "github-variable") {
        gh(["variable", "set", entry.remoteName, "--body", entry.value]);
      } else {
        // The value goes over stdin (`input`), never argv, so a local process
        // listing cannot read the secret while the write runs.
        gh(["secret", "set", entry.remoteName, "--env", GITHUB_ENVIRONMENT], entry.value);
      }
      console.log(
        `${entry.source} → ${targetLabel(entry.target)}:${entry.remoteName} (${entry.action === "update" ? "updated" : "created"})`,
      );
    } catch {
      failures += 1;
      console.error(
        `${entry.source} → ${targetLabel(entry.target)}:${entry.remoteName} (failed: ${"remote write failed; inspect provider-side diagnostics without exposing values"})`,
      );
    }
  }
  if (failures)
    console.error(
      "Promotion incomplete: remote stores may differ. Review each destination and explicitly rerun with --force after correcting the failure.",
    );
  else
    console.log(
      "Writes completed; encrypted values cannot be independently compared. Verify configuration before release.",
    );
  return { writes, failures };
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "invalid arguments");
    console.error(usage());
    return 1;
  }
  if (options.help) {
    console.log(usage());
    return 0;
  }

  if (!fs.existsSync(options.file)) {
    console.error(`${options.file} is missing; copy .env.production.example first`);
    return 1;
  }
  const tracked = isTracked(options.file);
  if (tracked && options.apply) {
    console.error(`${options.file} is tracked by git; refusing to push it`);
    return 1;
  }

  const parsed = parseEnvFile(fs.readFileSync(options.file, "utf8"));
  if (parsed.errors.length) {
    for (const error of parsed.errors) console.error(error);
    return 1;
  }

  const mode = options.apply ? "apply" : options.check ? "check" : "dry-run";
  console.log(`env:${mode} ${options.file} → ${options.target}`);
  if (tracked) console.log("note: this file is tracked; writes are refused (check mode only)");

  const validation = validateInputs(parsed.values, options);
  if (validation.errors.length || validation.missing.length || validation.invalid.length) {
    for (const line of formatPlan({ ...validation, entries: [] }, false)) console.error(line);
    return 1;
  }

  if (!options.apply) {
    const plan = planPush(parsed.values, options);
    const lines = formatPlan(plan, false);
    if (lines.length === 0) {
      console.log("nothing to do: no selected value would be pushed");
    } else {
      for (const line of lines) console.log(line);
    }
    return 0;
  }

  const { failures } = await ingest(options, parsed.values);
  return failures > 0 ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : "environment push failed");
      process.exitCode = 1;
    });
}
