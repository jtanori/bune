import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

/**
 * `unstable_cache` and `revalidateTag` need a Next request/render store, which
 * does not exist under Vitest, so they are replaced by
 * `tests/helpers/settings-cache-mock.ts`: a real cache with real tag
 * invalidation, shared across the single process the integration run uses.
 */

vi.mock("next/cache", async () => (await import("../helpers/settings-cache-mock")).nextCacheMock);

import { CONFIGURATION_KEY } from "@/modules/settings/registry";
import { invalidateSettingsCache } from "../helpers/settings-fixture";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog, appSettings, users } from "@/infrastructure/db/schema";
import {
  SettingsUpdateError,
  getSetting,
  getSettingValues,
  getStoredConfiguration,
  updateSettings,
} from "@/modules/settings/service";
import {
  buildLlmEnv,
  getEffectiveLlmBudgetConfig,
  getEffectiveLlmConfig,
} from "@/modules/settings/runtime";
import { resolveModulePolicy } from "@/modules/settings/policy";
import { getLlmBudgetConfig } from "@/modules/ai-deliverables/cost-controls";

/**
 * ISS-182 integration coverage — the claim this whole issue rests on.
 *
 * The unit tests prove the precedence maths; these prove it against real
 * Postgres and the real caching layer, which is where "the admin changed it and
 * it took effect" actually happens (or silently does not, if the cache tag is
 * wrong).
 *
 * Gate 4 provides PostgreSQL.
 */

const unique = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
let adminId: string;

/** Every env name this suite manipulates, restored after each test. */
const TOUCHED_ENV = [
  "MODULE_GENERATED_DELIVERABLES",
  "LLM_DAILY_TOKEN_BUDGET",
  "LLM_MAX_TOKENS_PER_ORDER",
  "LLM_MODEL",
  "LLM_BASE_URL",
  "LLM_API_KEY",
  // ISS-229: the legacy alias is now covered by a test below.
  "OPENAI_API_KEY",
] as const;
const originalEnv: Record<string, string | undefined> = {};

async function clearStoredConfiguration() {
  await db.delete(appSettings).where(eq(appSettings.key, CONFIGURATION_KEY));
  // Deleting the row is a configuration write like any other: without the tag
  // invalidation the cache keeps serving the previous answer, which made this
  // suite pass alone and fail when run after any other suite.
  invalidateSettingsCache();
}

beforeAll(async () => {
  for (const key of TOUCHED_ENV) originalEnv[key] = process.env[key];

  const [admin] = await db
    .insert(users)
    .values({
      email: `settings-admin-${unique}@example.test`,
      role: "admin",
      isActive: true,
    })
    .returning();
  adminId = admin!.id;

  // Start from a clean configuration row so env behaviour is observable.
  await clearStoredConfiguration();
});

afterEach(async () => {
  await clearStoredConfiguration();
  await db.delete(adminAuditLog).where(eq(adminAuditLog.actorUserId, adminId));
  for (const key of TOUCHED_ENV) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

afterAll(async () => {
  await clearStoredConfiguration();
  await db.delete(adminAuditLog).where(eq(adminAuditLog.actorUserId, adminId));
  await db.delete(users).where(eq(users.id, adminId));
});

describe("settings service against PostgreSQL (ISS-182)", () => {
  it("reads environment values as defaults when nothing is stored", async () => {
    process.env.MODULE_GENERATED_DELIVERABLES = "false";
    process.env.LLM_DAILY_TOKEN_BUDGET = "9000";

    const values = await getSettingValues();
    expect(values["module.generatedDeliverables"]).toBe(false);
    expect(values["llm.dailyTokenBudget"]).toBe(9000);
  });

  it("persists an admin change and makes it win over a contradictory env value", async () => {
    // The environment still says "false" — the redeploy trap this issue removes.
    process.env.MODULE_GENERATED_DELIVERABLES = "false";

    const changes = await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: { "module.generatedDeliverables": "true" },
    });
    expect(changes).toHaveLength(1);
    expect(changes[0]!.after).toBe(true);

    expect(await getSetting("module.generatedDeliverables")).toBe(true);

    const stored = await getStoredConfiguration();
    expect(stored["module.generatedDeliverables"]).toBe(true);
  });

  it("writes one audit row per changed key with before and after", async () => {
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: { "llm.dailyTokenBudget": "12345", "llm.maxTokensPerOrder": "6000" },
    });

    const rows = await db
      .select()
      .from(adminAuditLog)
      .where(eq(adminAuditLog.actorUserId, adminId));
    const settingsRows = rows.filter((row) => row.action === "settings.updated");
    expect(settingsRows).toHaveLength(2);
    for (const row of settingsRows) {
      expect(row.entityType).toBe("settings");
      expect(row.after).toHaveProperty("value");
    }
    const budgetRow = settingsRows.find((row) => row.entityId === "llm.dailyTokenBudget")!;
    expect(budgetRow.after).toEqual({ value: 12345 });
  });

  it("does not write an audit row when a value is unchanged", async () => {
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: { "llm.maxCompletionTokens": "2000" },
    });
    // Second save of the same value is a no-op, so the trail stays meaningful.
    const changes = await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: { "llm.maxCompletionTokens": "2000" },
    });
    expect(changes).toHaveLength(0);
  });

  it("preserves unrelated keys when saving a subset", async () => {
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: { "llm.dailyTokenBudget": "100" },
    });
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: { "llm.maxCompletionTokens": "1500" },
    });

    const stored = await getStoredConfiguration();
    expect(stored["llm.dailyTokenBudget"]).toBe(100);
    expect(stored["llm.maxCompletionTokens"]).toBe(1500);
  });

  it("rejects an invalid value without writing anything", async () => {
    await expect(
      updateSettings({
        actor: { id: adminId, email: "admin@example.test", role: "admin" },
        changes: { "llm.costAlertPct": "150", "llm.dailyTokenBudget": "500" },
      }),
    ).rejects.toBeInstanceOf(SettingsUpdateError);

    // The valid sibling in the same submit must not have been applied either:
    // a partially applied configuration is worse than a rejected one.
    const stored = await getStoredConfiguration();
    expect(stored["llm.dailyTokenBudget"]).toBeUndefined();
  });

  it("rejects an unknown setting key", async () => {
    await expect(
      updateSettings({
        actor: { id: adminId, email: "admin@example.test", role: "admin" },
        changes: { "not.a.setting": "x" },
      }),
    ).rejects.toMatchObject({ code: "unknown_setting" });
  });

  it("refuses a non-admin actor", async () => {
    await expect(
      updateSettings({
        actor: { id: adminId, email: "customer@example.test", role: "customer" },
        changes: { "llm.dailyTokenBudget": "1" },
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("LLM runtime bridge honours admin overrides (ISS-182)", () => {
  it("applies a stored budget over the environment", async () => {
    process.env.LLM_DAILY_TOKEN_BUDGET = "1000";
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: { "llm.dailyTokenBudget": "7777", "llm.maxTokensPerOrder": "4321" },
    });

    const budget = await getEffectiveLlmBudgetConfig();
    expect(budget.dailyTokenBudget).toBe(7777);
    expect(budget.maxTokensPerOrder).toBe(4321);
    // The raw env resolver is untouched — ISS-157's contract still holds.
    expect(getLlmBudgetConfig().dailyTokenBudget).toBe(1000);
  });

  it("passes administrator-set model and base URL through to the provider config", async () => {
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: { "llm.model": "gpt-4.1-mini", "llm.baseUrl": "https://openrouter.ai/api/v1" },
    });

    const config = await getEffectiveLlmConfig();
    expect(config.model).toBe("gpt-4.1-mini");
    expect(config.baseUrl).toBe("https://openrouter.ai/api/v1");
    // Provider is inferred from the base URL, as ISS-157 designed.
    expect(config.provider).toBe("openrouter");
  });

  it("never leaks the API key into the synthesized env map from the database", async () => {
    const env = await buildLlmEnv({
      LLM_API_KEY: "sk-test-secret",
      MODULE_GENERATED_DELIVERABLES: "true",
    });
    // The key came from the real environment and is passed through; nothing in
    // the settings row can overwrite or expose it.
    expect(env.LLM_API_KEY).toBe("sk-test-secret");
    const stored = await getStoredConfiguration();
    expect(JSON.stringify(stored)).not.toContain("sk-test-secret");
  });
});

describe("module policy gate (ISS-182)", () => {
  it("is off by default with no stored configuration", async () => {
    const policy = await resolveModulePolicy();
    expect(policy.enabled).toBe(false);
    expect(policy.reason).toBe("disabled");
  });

  it("is on once an admin enables it and a key is present", async () => {
    process.env.LLM_API_KEY = "sk-test-key";
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: {
        "module.generatedDeliverables": "true",
        "llm.baseUrl": "https://api.openai.com/v1",
      },
    });

    const policy = await resolveModulePolicy();
    expect(policy.enabled).toBe(true);
    expect(policy.reason).toBe("enabled");
  });

  it("reports missing_provider_key instead of pretending the module works", async () => {
    delete process.env.LLM_API_KEY;
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: {
        "module.generatedDeliverables": "true",
        "llm.baseUrl": "https://api.openai.com/v1",
      },
    });

    const policy = await resolveModulePolicy();
    expect(policy.enabled).toBe(false);
    expect(policy.reason).toBe("missing_provider_key");
  });

  it("allows a local base URL without a key", async () => {
    delete process.env.LLM_API_KEY;
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: {
        "module.generatedDeliverables": "true",
        "llm.baseUrl": "http://localhost:11434/v1",
      },
    });

    const policy = await resolveModulePolicy();
    expect(policy.enabled).toBe(true);
  });

  /**
   * ISS-229 — the invariant, stated as an invariant.
   *
   * The defect was not a wrong answer in one place; it was two resolvers answering
   * differently. So the assertion is equality: for every URL, the policy's answer
   * must be exactly the adapter config's `isConfigured`. A future edit to either
   * side breaks this without anyone having to remember a table of four cases.
   */
  it.each([
    ["http://localhost:11434/v1", true],
    ["http://127.0.0.1:11434/v1", true],
    ["http://host.docker.internal:11434/v1", true],
    ["http://[::1]:11434/v1", true],
    ["https://api.openai.com/v1", false],
    ["https://localhost.evil.example.com/v1", false],
  ])("agrees with the adapter for %s without a key", async (baseUrl, expected) => {
    delete process.env.LLM_API_KEY;
    delete process.env.OPENAI_API_KEY;
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: { "module.generatedDeliverables": "true", "llm.baseUrl": baseUrl },
    });

    const policy = await resolveModulePolicy();
    const config = await getEffectiveLlmConfig();

    expect(policy.enabled).toBe(config.isConfigured);
    expect(policy.enabled).toBe(expected);
    expect(policy.reason).toBe(expected ? "enabled" : "missing_provider_key");
  });

  it("accepts the legacy OPENAI_API_KEY alias for a remote provider", async () => {
    // The policy used to read only LLM_API_KEY while the adapter also honoured the
    // legacy alias — a configured deployment reported as unconfigured.
    delete process.env.LLM_API_KEY;
    process.env.OPENAI_API_KEY = "sk-legacy-alias";
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: {
        "module.generatedDeliverables": "true",
        "llm.baseUrl": "https://api.openai.com/v1",
      },
    });

    const policy = await resolveModulePolicy();
    expect(policy.enabled).toBe(true);
    expect((await getEffectiveLlmConfig()).isConfigured).toBe(true);
  });

  it("reports a switched-off module as disabled, never as missing a key", async () => {
    await updateSettings({
      actor: { id: adminId, email: "admin@example.test", role: "admin" },
      changes: {
        "module.generatedDeliverables": "false",
        "llm.baseUrl": "https://api.openai.com/v1",
      },
    });
    const policy = await resolveModulePolicy();
    expect(policy).toEqual({ enabled: false, reason: "disabled" });
  });
});
