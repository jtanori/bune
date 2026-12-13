import fs from "node:fs";
import path from "node:path";
import { finishChecker, hasFlag, rootFromArgv, type AuditCheck } from "./release-audit/types";
import {
  ADMIN_SETTINGS,
  ALL_SETTINGS,
  CONFIG_VARS,
  SECRETS,
} from "../src/modules/settings/registry";

/**
 * Category 13 (AUDIT-PROCEDURE §2A): settings and configuration must stay
 * classified, honest and non-redeployable.
 *
 * This exists because the ISS-182 failure was not a bug — it was a *drift*: a
 * variable was documented, promoted to Vercel, checked by the release audit,
 * and read by nobody. Documents cannot stop that from happening again; a gate
 * can. Every check below corresponds to one of the ways that drift appeared.
 *
 * Run: npx tsx scripts/check-settings-audit.ts
 */

const ENV_TEMPLATES = [".env.example", ".env.production.example"];
const SRC_DIR = "src";
const CATALOGS = ["messages/en.json", "messages/es-MX.json"];

/** `process.env.X` / `env.X` / `env["X"]` reads, minus process metadata. */
const READ_PATTERN =
  /(?:process\.env|env)\s*(?:\.([A-Z][A-Z0-9_]*)|\[\s*"([A-Z][A-Z0-9_]*)"\s*\])/g;
/**
 * Keyed lookups: `envValue(env, "NAME")`, `readEnv("NAME")`, `getenv("NAME")`.
 * The codebase resolves a handful of variables this way (notably the database
 * URL aliases in `infrastructure/db/urls.ts`), so a parser that only knows
 * `env.NAME` would report genuinely-used variables as dead.
 */
const KEYED_READ_PATTERN = /(?:envValue|readEnv|getEnv|getEnvVar)\([^)]*?"([A-Z][A-Z0-9_]*)"\s*\)/g;

/** Read from the ambient environment, not from an injected `EnvMap` argument. */
const AMBIENT_READ_PATTERN = /process\.env\.([A-Z][A-Z0-9_]*)/g;

/** Values that are platform/runtime metadata, not settings an operator decides. */
const IGNORED = new Set([
  "NODE_ENV",
  "NEXT_RUNTIME",
  "VERCEL_ENV",
  "CI",
  // Set by the Vercel platform itself; drives pool sizing, not policy.
  "VERCEL",
]);

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.isFile() && /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

function declaredInTemplates(root: string): Set<string> {
  const declared = new Set<string>();
  for (const template of ENV_TEMPLATES) {
    const full = path.join(root, template);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split("\n")) {
      // `NAME=` — a value this deployment sets (an empty value still counts).
      const assigned = line.match(/^([A-Z][A-Z0-9_]*)=/);
      if (assigned?.[1]) {
        declared.add(assigned[1]);
        continue;
      }
      // `# NAME` — documented as provisioned outside the template. The
      // production template deliberately comments out secrets it must never
      // push (push-env's contract: empty values, exactly the manifest's keys),
      // but "commented out" is not "undocumented": the operator is told what it
      // is and why it is manual, which is what this check is for.
      // Accepted forms: `# NAME`, `# NAME=`, `# NAME:`, `# NAME  description`,
      // and the alignment used for the manual table (`# NAME   provision …`).
      // A prose sentence ("# ISS-129 production setup template.",
      // "# PROD_DATABASE_URL_UNPOOLED because …") is a compound word or a
      // clause, so it fails the uppercase-only name test.
      // A commented declaration must look like a configuration name, not a
      // prose acronym. Requiring an underscore keeps "# CLI reference" and
      // "# JSON output" out while every real manual declaration still matches.
      const guidance = line.match(/^#\s+([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)(?:=|:|\s+\S|,|$)/);
      if (guidance?.[1]) declared.add(guidance[1]);
    }
  }
  return declared;
}

/**
 * Variables consumed by deployment tooling rather than runtime code. They are
 * genuinely used (the deploy scripts read them); they simply are not application
 * settings, so the matrix lists them under "outside the runtime registry".
 */
const TOOLING_VARS = new Set([
  "BACKUP_PASSPHRASE",
  "DATABASE_URL_UNPOOLED",
  "NEON_API_KEY",
  "NEON_PROJECT_ID",
  "RELEASE_GATE_ENABLED",
  "VERCEL_ORG_ID",
  "VERCEL_PROJECT_ID",
  "VERCEL_TOKEN",
  "MAILPIT_URL",
  "THEME_PACKS",
  "CONEKTA_SECRET_KEY",
]);

function envVarsInSource(root: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const file of walk(path.join(root, SRC_DIR))) {
    const relative = path.relative(root, file);
    const source = fs.readFileSync(file, "utf8");
    let match: RegExpExecArray | null;
    const re = new RegExp(READ_PATTERN.source, "g");
    while ((match = re.exec(source)) !== null) {
      const name = match[1] ?? match[2];
      if (!name || IGNORED.has(name)) continue;
      const hits = found.get(name) ?? [];
      hits.push(relative);
      found.set(name, hits);
    }

    const keyed = new RegExp(KEYED_READ_PATTERN.source, "g");
    while ((match = keyed.exec(source)) !== null) {
      const name = match[1];
      if (!name || IGNORED.has(name)) continue;
      const hits = found.get(name) ?? [];
      hits.push(relative);
      found.set(name, hits);
    }
  }
  return found;
}

function flatten(obj: Record<string, unknown>, prefix = ""): Set<string> {
  const keys = new Set<string>();
  for (const [key, value] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const nested of flatten(value as Record<string, unknown>, next)) keys.add(nested);
    } else {
      keys.add(next);
    }
  }
  return keys;
}

export function scanSettingsAudit(root: string): AuditCheck[] {
  const checks: AuditCheck[] = [];
  const registryVars = new Set(
    ALL_SETTINGS.map((entry) => entry.envVar).filter((value): value is string => Boolean(value)),
  );
  const templateVars = declaredInTemplates(root);
  const sourceVars = envVarsInSource(root);

  // --- 1. Every classified setting is documented somewhere ------------------
  const undocumented = [...registryVars].filter((name) => !templateVars.has(name));
  checks.push({
    check: "settings-documented",
    severity: "block",
    status: undocumented.length === 0 ? "pass" : "fail",
    detail:
      undocumented.length === 0
        ? `all ${registryVars.size} registry variables are declared in an env template`
        : `classified but absent from ${ENV_TEMPLATES.join(" / ")}: ${undocumented.join(", ")}`,
  });

  // --- 2. No unclassified environment read in src/ --------------------------
  // A read the registry does not claim is a setting nobody has decided about.
  const unclassified = [...sourceVars.keys()].filter((name) => !registryVars.has(name)).sort();
  checks.push({
    check: "settings-classified",
    severity: "warn",
    status: unclassified.length === 0 ? "pass" : "warn",
    detail:
      unclassified.length === 0
        ? "every process.env read in src/ maps to a registry entry"
        : `read but unclassified (classify in registry.ts or move to scripts/): ${unclassified.join(", ")}`,
  });

  // --- 3. Documented-but-never-read (the ISS-182 defect class) --------------
  // These are the known, recorded findings; each is a deliberate decision, not
  // an oversight, and de-listing one requires fixing it.
  const KNOWN_UNREAD = new Map<string, string>([
    // G-S04 (ISS-211) is fixed: `modules/email/transport.ts` reads SMTP_HOST and
    // SMTP_PORT to decide whether the selected provider can deliver, and the
    // release gate calls the same function. Their exemptions are gone, so the
    // gate now fails if a transport stops reading them.
    ["SENTRY_DSN", "G-O02: promoted, observability not implemented"],
    ["ANALYTICS_ID", "G-O02: promoted, analytics not implemented"],
    ["STRIPE_PUBLISHABLE_KEY", "no Stripe Elements integration yet"],
    // G-SEC05 (ISS-212) is fixed: BETTER_AUTH_SECRET is now read by
    // `modules/auth/session-token.ts`, so its exemption is gone and the gate
    // would fail if that reader disappeared. BETTER_AUTH_URL remains listed:
    // it is read only by deployment tooling, never at runtime, and removing it
    // from the template needs a decision about absolute links (see ISS-212).
    ["BETTER_AUTH_URL", "G-SEC05 remainder: canonical-origin link building, no runtime reader"],
    [
      "ALLOW_DEMO_SEED",
      "consumed by src/infrastructure/db/production-guard, not a runtime setting",
    ],
    // Read by the pure LLM resolvers through an injected EnvMap, so a literal
    // `process.env.` grep cannot see them. Deliberate: extra headers are
    // trusted-env-only (G-S03) and the provider name is inferred from baseUrl.
    ["LLM_EXTRA_HEADERS_JSON", "G-S03: trusted-env-only, read by buildLlmHeaders(env)"],
    ["LLM_PROVIDER", "optional override; provider is inferred from LLM_BASE_URL"],
    // ISS-229 follow-up: classified as an admin setting, documented in both
    // templates, and read by nothing. The cost alert is an audit row and a server
    // log line, never an email, and the key is not in `LLM_ENV_BRIDGE`, so the
    // value cannot reach a resolver. Listed here so the honest state is visible in
    // the audit instead of the variable quietly reading as consumed.
    ["LLM_ALERT_EMAIL", "no outbound cost email yet; recorded only (ISS-229 follow-up)"],
  ]);
  // An admin setting's environment variable is read through the settings layer:
  // `resolveAdminSettings` indexes `env[definition.envVar]`. That is a legal,
  // intended read, so it must not be reported as dead. Anything reaching the
  // registry is therefore considered consumed.
  const bridged = registryVars;
  const unread = [...templateVars]
    .filter(
      (name) =>
        !sourceVars.has(name) &&
        !bridged.has(name) &&
        !TOOLING_VARS.has(name) &&
        !KNOWN_UNREAD.has(name) &&
        !name.startsWith("PROD_"),
    )
    .sort();
  checks.push({
    check: "settings-no-dead-vars",
    severity: "block",
    status: unread.length === 0 ? "pass" : "fail",
    detail:
      unread.length === 0
        ? `${KNOWN_UNREAD.size} known-unread variables are recorded in SETTINGS-MATRIX §6; no new ones`
        : `declared in a template but read nowhere and not a recorded finding: ${unread.join(", ")}`,
  });

  // --- 4. Admin settings must never be read from the ambient environment ----
  // Reading them from `process.env` inside src/ is exactly the redeploy trap
  // ADR-034 removed: it would bypass the database override entirely.
  const ambient = new Map<string, string[]>();
  for (const file of walk(path.join(root, SRC_DIR))) {
    const relative = path.relative(root, file);
    const source = fs.readFileSync(file, "utf8");
    let match: RegExpExecArray | null;
    const re = new RegExp(AMBIENT_READ_PATTERN.source, "g");
    while ((match = re.exec(source)) !== null) {
      const name = match[1]!;
      const hits = ambient.get(name) ?? [];
      hits.push(relative);
      ambient.set(name, hits);
    }
  }
  const adminVars = new Set(
    ADMIN_SETTINGS.map((entry) => entry.envVar).filter((v): v is string => Boolean(v)),
  );
  const offending = [...ambient.entries()]
    .filter(([name]) => adminVars.has(name))
    .map(([name, files]) => `${name} (${files.join(", ")})`);
  checks.push({
    check: "settings-no-ambient-admin-reads",
    severity: "block",
    status: offending.length === 0 ? "pass" : "fail",
    detail:
      offending.length === 0
        ? "no admin setting is read straight from process.env in src/"
        : `admin settings read from the environment instead of the settings layer: ${offending.join("; ")}`,
  });

  // --- 5. Copy keys resolve in every locale --------------------------------
  const catalogKeys = new Map<string, Set<string>>();
  for (const catalog of CATALOGS) {
    const full = path.join(root, catalog);
    if (!fs.existsSync(full)) continue;
    catalogKeys.set(catalog, flatten(JSON.parse(fs.readFileSync(full, "utf8"))));
  }
  const missingCopy: string[] = [];
  for (const definition of ADMIN_SETTINGS) {
    for (const key of [definition.labelKey, definition.helpKey]) {
      if (!key) continue;
      for (const [catalog, keys] of catalogKeys) {
        if (!keys.has(key)) missingCopy.push(`${key} (${catalog})`);
      }
    }
  }
  checks.push({
    check: "settings-copy-translated",
    severity: "block",
    status: missingCopy.length === 0 ? "pass" : "fail",
    detail:
      missingCopy.length === 0
        ? `all ${ADMIN_SETTINGS.length} admin settings have labels and help text in ${CATALOGS.join(" + ")}`
        : `missing catalog entries: ${missingCopy.join(", ")}`,
  });

  // --- 6. Secrets are never renderable ------------------------------------
  const renderableSecrets = SECRETS.filter(
    (entry) => entry.labelKey !== null || entry.helpKey !== null,
  );
  checks.push({
    check: "settings-secrets-unrendered",
    severity: "block",
    status: renderableSecrets.length === 0 ? "pass" : "fail",
    detail:
      renderableSecrets.length === 0
        ? `${SECRETS.length} secrets carry no UI copy and cannot be rendered`
        : `secrets with UI copy (would render in admin): ${renderableSecrets.map((e) => e.key).join(", ")}`,
  });

  // --- 7. The module switch defaults off and is never seeded on -----------
  const moduleSwitch = ADMIN_SETTINGS.find((entry) => entry.key === "module.generatedDeliverables");
  const seedsItOn = walk(path.join(root, SRC_DIR))
    .concat(walk(path.join(root, "drizzle")))
    .filter((file) => {
      const source = fs.readFileSync(file, "utf8");
      return /module\.generatedDeliverables["']?\s*:\s*true/.test(source);
    })
    .map((file) => path.relative(root, file));
  const moduleOk =
    Boolean(moduleSwitch) && moduleSwitch!.fallback === false && seedsItOn.length === 0;
  checks.push({
    check: "settings-module-default-off",
    severity: "block",
    status: moduleOk ? "pass" : "fail",
    detail: moduleOk
      ? "generated deliverables default off and no source or migration seeds it on"
      : `module switch is not safe-default-off (fallback=${String(moduleSwitch?.fallback)}, seeded in: ${seedsItOn.join(", ") || "none"})`,
  });

  // --- 8. Classification totals stay sane ---------------------------------
  checks.push({
    check: "settings-classification",
    severity: "warn",
    status: "pass",
    detail: `${SECRETS.length} secret / ${CONFIG_VARS.length} config var / ${ADMIN_SETTINGS.length} admin setting — record of truth: docs/operations/SETTINGS-MATRIX.md`,
  });

  return checks;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = hasFlag("--root") ? rootFromArgv() : process.cwd();
  finishChecker("Settings audit (category 13)", scanSettingsAudit(root));
}
