import { describe, it, expect } from "vitest";
import {
  coerceSetting,
  envDefaultFor,
  resolveAdminSettings,
  resolvedValues,
} from "@/modules/settings/values";
import { ADMIN_SETTINGS, ADMIN_SETTINGS_BY_KEY } from "@/modules/settings/registry";

/**
 * ISS-182 — resolution precedence.
 *
 * The rule the user asked for: config vars in Vercel supply *defaults* into the
 * admin configuration, and the admin can change them at runtime without a
 * redeploy. These tests pin that exact order, because getting it backwards
 * would silently re-apply a stale `MODULE_GENERATED_DELIVERABLES=false` and put
 * the redeploy trap back.
 */

const moduleDef = ADMIN_SETTINGS_BY_KEY.get("module.generatedDeliverables")!;
const budgetDef = ADMIN_SETTINGS_BY_KEY.get("llm.dailyTokenBudget")!;

describe("settings resolution precedence (ISS-182)", () => {
  it("prefers the stored admin value over the environment", () => {
    const resolved = resolveAdminSettings({
      stored: { "module.generatedDeliverables": true },
      env: { MODULE_GENERATED_DELIVERABLES: "false" },
    });
    const entry = resolved.get("module.generatedDeliverables")!;
    expect(entry.value).toBe(true);
    expect(entry.source).toBe("stored");
  });

  it("falls back to the environment when nothing is stored", () => {
    const resolved = resolveAdminSettings({
      stored: {},
      env: { MODULE_GENERATED_DELIVERABLES: "true" },
    });
    const entry = resolved.get("module.generatedDeliverables")!;
    expect(entry.value).toBe(true);
    expect(entry.source).toBe("env");
  });

  it("is off when neither the database nor the environment says otherwise", () => {
    const resolved = resolveAdminSettings({ stored: {}, env: {} });
    const entry = resolved.get("module.generatedDeliverables")!;
    expect(entry.value).toBe(false);
    expect(entry.source).toBe("fallback");
  });

  it("ignores an invalid stored value and reports it", () => {
    const resolved = resolveAdminSettings({
      stored: { "llm.dailyTokenBudget": "not-a-number" },
      env: { LLM_DAILY_TOKEN_BUDGET: "5000" },
    });
    const entry = resolved.get("llm.dailyTokenBudget")!;
    expect(entry.value).toBe(5000);
    expect(entry.source).toBe("env");
    expect(entry.invalid).toBe(true);
  });

  it("falls all the way back when both stored and env are invalid", () => {
    const resolved = resolveAdminSettings({
      stored: { "llm.maxCompletionTokens": "0" },
      env: { LLM_MAX_COMPLETION_TOKENS: "-5" },
    });
    const entry = resolved.get("llm.maxCompletionTokens")!;
    expect(entry.value).toBe(2000);
    expect(entry.source).toBe("fallback");
    expect(entry.invalid).toBe(true);
  });

  it("resolves every admin setting exactly once", () => {
    const resolved = resolveAdminSettings({ stored: {}, env: {} });
    expect(resolved.size).toBe(ADMIN_SETTINGS.length);
    for (const definition of ADMIN_SETTINGS) {
      expect(resolved.has(definition.key), definition.key).toBe(true);
    }
  });

  it("drops provenance in the value-only view", () => {
    const values = resolvedValues(resolveAdminSettings({ stored: {}, env: {} }));
    expect(values["module.generatedDeliverables"]).toBe(false);
    expect(Object.keys(values).length).toBe(ADMIN_SETTINGS.length);
  });
});

describe("setting coercion (ISS-182)", () => {
  it("accepts the string forms an env var or form field produces", () => {
    expect(coerceSetting(moduleDef, "TRUE")).toBe(true);
    expect(coerceSetting(moduleDef, "1")).toBe(true);
    // Anything that is not an affirmative word is off, so a typo cannot enable
    // a paid feature.
    expect(coerceSetting(moduleDef, "yes please")).toBe(false);
    expect(coerceSetting(moduleDef, "flase")).toBe(false);
  });

  it("rejects empty and missing values instead of coercing them", () => {
    expect(coerceSetting(budgetDef, "")).toBeUndefined();
    expect(coerceSetting(budgetDef, "   ")).toBeUndefined();
    expect(coerceSetting(budgetDef, undefined)).toBeUndefined();
    expect(coerceSetting(budgetDef, null)).toBeUndefined();
  });

  it("enforces numeric bounds", () => {
    const pct = ADMIN_SETTINGS_BY_KEY.get("llm.costAlertPct")!;
    expect(coerceSetting(pct, "101")).toBeUndefined();
    expect(coerceSetting(pct, "80")).toBe(80);
    const temp = ADMIN_SETTINGS_BY_KEY.get("llm.temperature")!;
    expect(coerceSetting(temp, "2.5")).toBeUndefined();
    expect(coerceSetting(temp, "0.2")).toBe(0.2);
  });

  it("validates enumerations", () => {
    const format = ADMIN_SETTINGS_BY_KEY.get("llm.responseFormat")!;
    expect(coerceSetting(format, "json_schema")).toBe("json_schema");
    expect(coerceSetting(format, "yaml")).toBeUndefined();
  });

  it("validates URLs", () => {
    const baseUrl = ADMIN_SETTINGS_BY_KEY.get("llm.baseUrl")!;
    expect(coerceSetting(baseUrl, "https://openrouter.ai/api/v1")).toBe(
      "https://openrouter.ai/api/v1",
    );
    expect(coerceSetting(baseUrl, "not a url")).toBeUndefined();
  });

  it("reports the environment default, falling back to the registry", () => {
    expect(envDefaultFor(budgetDef, { LLM_DAILY_TOKEN_BUDGET: "1234" })).toBe(1234);
    expect(envDefaultFor(budgetDef, {})).toBe(0);
  });
});
