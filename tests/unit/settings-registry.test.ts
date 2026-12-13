import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import {
  ADMIN_SETTINGS,
  CONFIG_VARS,
  SECRETS,
  ALL_SETTINGS,
  adminSettingEnvVars,
} from "@/modules/settings/registry";
import {
  SETTING_COPY_KEYS,
  buildSettingCopyMap,
  resolveSettingCopy,
} from "@/modules/settings/copy";

/**
 * ISS-182 — the settings registry has to stay true to the code and to the env
 * templates, or the audit it implements becomes fiction again.
 *
 * These are static checks on purpose: the failure mode being guarded against is
 * "a variable is documented in `.env.example` and validated by the release
 * audit, but nothing reads it" — which is exactly what
 * `MODULE_GENERATED_DELIVERABLES` was before this issue. A unit test cannot
 * observe a linter's blind spot, but it can pin the registry to the templates.
 */

const REPO_ROOT = process.cwd();

/** Flatten a nested catalog into `a.b.c` keys. */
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
const ENV_FILES = [".env.example", ".env.production.example"];

function declaredEnvVars(): Set<string> {
  const declared = new Set<string>();
  for (const file of ENV_FILES) {
    const full = path.join(REPO_ROOT, file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split("\n")) {
      const match = line.match(/^([A-Z][A-Z0-9_]*)=/);
      if (match?.[1]) declared.add(match[1]);
    }
  }
  return declared;
}

function readAllSource(): string {
  const parts: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) parts.push(fs.readFileSync(full, "utf8"));
    }
  };
  walk(path.join(REPO_ROOT, "src"));
  return parts.join("\n");
}

describe("settings registry (ISS-182)", () => {
  it("assigns every setting exactly one home", () => {
    for (const definition of ALL_SETTINGS) {
      expect(["secret", "config-var", "admin-setting"]).toContain(definition.home);
    }
    expect(ALL_SETTINGS.length).toBe(ADMIN_SETTINGS.length + CONFIG_VARS.length + SECRETS.length);
  });

  it("gives every setting a unique key", () => {
    const keys = ALL_SETTINGS.map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("gives every setting a unique environment variable", () => {
    const vars = ALL_SETTINGS.map((entry) => entry.envVar).filter((value): value is string =>
      Boolean(value),
    );
    expect(new Set(vars).size).toBe(vars.length);
  });

  it("never marks an admin setting as sensitive without a schema", () => {
    for (const definition of ADMIN_SETTINGS) {
      expect(definition.schema, definition.key).toBeDefined();
    }
  });

  it("gives every renderable setting copy keys and no other setting any", () => {
    // Admin settings are rendered on the configuration screen; config vars and
    // secrets are environment-only and must stay unrendered. Making the second
    // half explicit means a future "let's show secrets in the UI" change has to
    // delete an assertion rather than slip in unnoticed.
    for (const definition of ADMIN_SETTINGS) {
      expect(definition.labelKey, definition.key).toBeTruthy();
      expect(definition.helpKey, definition.key).toBeTruthy();
    }
    for (const definition of [...CONFIG_VARS, ...SECRETS]) {
      expect(definition.labelKey, definition.key).toBeNull();
      expect(definition.helpKey, definition.key).toBeNull();
    }
  });

  it("keeps the generated-deliverables module default-off", () => {
    const definition = ADMIN_SETTINGS.find((entry) => entry.key === "module.generatedDeliverables");
    expect(definition).toBeDefined();
    expect(definition?.fallback).toBe(false);
    expect(definition?.safeDefaultOff).toBe(true);
    // The env template must agree with the registry's fallback.
    const template = fs.readFileSync(path.join(REPO_ROOT, ".env.example"), "utf8");
    expect(template).toMatch(/^MODULE_GENERATED_DELIVERABLES=false$/m);
  });

  it("only classifies credentials as secrets", () => {
    // A secret that is not actually sensitive would be a classification error;
    // every secret must be flagged so it can never be rendered or audited.
    for (const definition of SECRETS) {
      expect(definition.sensitive, definition.key).toBe(true);
    }
  });

  it("declares every admin-setting env default in at least one template", () => {
    // A default an operator cannot discover is not a default. Either the env
    // var is documented in a template, or the setting has no env seeding.
    const declared = declaredEnvVars();
    const undocumented = adminSettingEnvVars().filter((value) => !declared.has(value));
    expect(undocumented).toEqual([]);
  });

  it("routes LLM configuration through the settings layer, not direct env reads", () => {
    // The whole point of ISS-182: an administrator must be able to change the
    // model, budget or module switch without a redeploy. If the service went
    // back to reading `process.env` directly, these overrides would be dead.
    const service = fs.readFileSync(
      path.join(REPO_ROOT, "src/modules/ai-deliverables/service.ts"),
      "utf8",
    );
    expect(service).toContain("getEffectiveLlmBudgetConfig");
    expect(service).toContain("resolveModulePolicy");
    expect(service).not.toContain("this.budget.");
  });

  /**
   * ISS-229: "is this provider local?" had three answers in three files. The unit
   * truth table pins the helper; this pins the *call sites*, because the defect was
   * never a wrong answer inside one function — it was two functions disagreeing, and
   * a fourth copy is how it would come back.
   */
  it("keeps local-provider detection in one module", () => {
    const read = (relative: string) => fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
    // Comments explain the history (and name the hosts); only code counts here.
    const stripComments = (source: string) =>
      source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

    const helper = read("src/modules/ai-deliverables/local-endpoint.ts");
    expect(helper).toContain("host.docker.internal");

    const policy = read("src/modules/settings/policy.ts");
    const llmConfig = read("src/modules/ai-deliverables/llm-config.ts");
    const adapter = read("src/modules/ai-deliverables/adapters/openai.ts");

    for (const source of [policy, llmConfig, adapter].map(stripComments)) {
      expect(source).not.toContain("host.docker.internal");
      expect(source).not.toMatch(/localhost|127\.0\.0\.1/);
      expect(source).not.toMatch(/process\.env\.LLM_API_KEY/);
    }

    // …and every caller asks it.
    expect(policy).toContain("getEffectiveLlmConfig");
    expect(llmConfig).toContain("resolveProviderCredentialState");
    expect(adapter).toContain("resolveProviderCredentialState");
  });

  it("does not read the generated-deliverables flag from the environment at runtime", () => {
    const source = readAllSource();
    const reads = source.match(/process\.env\.MODULE_GENERATED_DELIVERABLES/g) ?? [];
    expect(reads).toEqual([]);
  });

  it("resolves every copy key in both locales", () => {
    // The registry stores keys; the catalogs must actually define them. This is
    // the check that stops a new admin setting from rendering two blank lines.
    const en = flatten(
      JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8")),
    );
    const es = flatten(
      JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "messages/es-MX.json"), "utf8")),
    );

    for (const definition of ADMIN_SETTINGS) {
      for (const key of [definition.labelKey, definition.helpKey]) {
        expect(key, definition.key).toBeTruthy();
        expect(en.has(key!), `${key} missing from messages/en.json`).toBe(true);
        expect(es.has(key!), `${key} missing from messages/es-MX.json`).toBe(true);
      }
    }
  });

  /**
   * ISS-229 follow-up: `llm.alertEmail` is stored, promoted and editable, but no
   * runtime code reads it — the cost alert is an audit row plus a log line. The UI
   * must therefore not promise delivery. This pins the honesty to the copy, which is
   * where an operator would otherwise be misled.
   */
  it("does not promise cost-alert email delivery it cannot perform", () => {
    const read = (file: string) =>
      JSON.parse(fs.readFileSync(path.join(REPO_ROOT, file), "utf8")) as {
        Settings: Record<string, string>;
      };
    const en = read("messages/en.json").Settings;
    const es = read("messages/es-MX.json").Settings;

    expect(en.llmAlertEmailLabel).toMatch(/not sent yet/i);
    expect(en.llmAlertEmailHelp).toMatch(/recorded only/i);
    expect(es.llmAlertEmailLabel).toMatch(/no se envía/i);
    expect(es.llmAlertEmailHelp).toMatch(/solo se guarda/i);

    // …and the reader really is absent: no source file may call an email transport
    // with this setting. If someone wires it, this test should be deleted with the
    // copy change, deliberately.
    const service = fs.readFileSync(
      path.join(REPO_ROOT, "src/modules/ai-deliverables/service.ts"),
      "utf8",
    );
    expect(service).not.toMatch(/alertEmail/i);
  });

  it("keeps the exhaustive copy map in step with the registry", () => {
    // `buildSettingCopyMap` uses literal translator calls so the i18n scanner
    // can verify them, which means it is hand-maintained. This is the gate that
    // makes that maintenance automatic instead of aspirational.
    const mapped = Object.keys(SETTING_COPY_KEYS).sort();
    const registered = ADMIN_SETTINGS.map((entry) => entry.key).sort();
    expect(mapped).toEqual(registered);

    for (const definition of ADMIN_SETTINGS) {
      expect(SETTING_COPY_KEYS[definition.key], definition.key).toBe(definition.labelKey);
    }
  });

  it("provides a translation for every key the copy map asks for", () => {
    const requested: string[] = [];
    buildSettingCopyMap((key) => {
      requested.push(key);
      return key;
    });
    expect(requested.length).toBe(ADMIN_SETTINGS.length * 2);
    const en = flatten(
      JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8")),
    );
    for (const key of requested) expect(en.has(key), key).toBe(true);
  });

  it("refuses to resolve copy for a definition with no copy keys", () => {
    // Rendering an unrendered-by-design definition must fail loudly, not print
    // an empty label.
    const secret = SECRETS[0]!;
    expect(() => resolveSettingCopy((key) => key, secret)).toThrow(/has no copy keys/);
  });
});
