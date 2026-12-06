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
    const vars = ALL_SETTINGS.map((entry) => entry.envVar).filter((value): value is string => Boolean(value));
    expect(new Set(vars).size).toBe(vars.length);
  });

  it("documents a reason for every config var that cannot be DB-backed", () => {
    for (const definition of CONFIG_VARS) {
      expect(definition.reason.length, definition.key).toBeGreaterThan(20);
    }
  });

  it("never marks an admin setting as sensitive without a schema", () => {
    for (const definition of ADMIN_SETTINGS) {
      expect(definition.schema, definition.key).toBeDefined();
      expect(definition.help.length, definition.key).toBeGreaterThan(20);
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

  it("does not read the generated-deliverables flag from the environment at runtime", () => {
    const source = readAllSource();
    const reads = source.match(/process\.env\.MODULE_GENERATED_DELIVERABLES/g) ?? [];
    expect(reads).toEqual([]);
  });
});
