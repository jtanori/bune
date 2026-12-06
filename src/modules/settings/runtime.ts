import "server-only";
import type { EnvMap } from "@/modules/ai-deliverables/cost-controls";
import { getLlmBudgetConfig, type LlmBudgetConfig } from "@/modules/ai-deliverables/cost-controls";
import { getLlmConfig, type LlmConfig } from "@/modules/ai-deliverables/llm-config";
import { getSettingValues } from "./service";

/**
 * ISS-182: bridge admin configuration into the existing, already-pure LLM
 * resolvers.
 *
 * `getLlmConfig(env)` and `getLlmBudgetConfig(env)` were written for exactly
 * this: they take an `EnvMap` and read nothing else. Rather than rewrite every
 * call site to speak "settings keys", we synthesize an environment map whose
 * values are the *resolved* settings and hand it to the unchanged functions.
 *
 * This keeps the cost-control maths, pricing table and diagnostics identical
 * to ISS-157 while making the module and its budgets admin-editable at runtime.
 *
 * Credentials are deliberately excluded: `LLM_API_KEY` keeps coming from the
 * real environment, because a secret never belongs in the database.
 */

/**
 * Settings key -> the environment name the LLM resolvers read. A setting that
 * has no stored/environment value is omitted so the resolver's own default wins.
 */
const LLM_ENV_BRIDGE: Readonly<Record<string, string>> = {
  "llm.model": "LLM_MODEL",
  "llm.baseUrl": "LLM_BASE_URL",
  "llm.temperature": "LLM_TEMPERATURE",
  "llm.timeoutMs": "LLM_TIMEOUT_MS",
  "llm.responseFormat": "LLM_RESPONSE_FORMAT",
  "llm.authScheme": "LLM_AUTH_SCHEME",
  "llm.dailyTokenBudget": "LLM_DAILY_TOKEN_BUDGET",
  "llm.maxTokensPerOrder": "LLM_MAX_TOKENS_PER_ORDER",
  "llm.maxCompletionTokens": "LLM_MAX_COMPLETION_TOKENS",
  "llm.costAlertPct": "LLM_COST_ALERT_PCT",
};

/**
 * Build the environment map the LLM resolvers should see: real environment
 * first (so credentials and any operator-added provider extras pass through),
 * then the resolved settings laid over the administrator-controlled keys.
 */
export async function buildLlmEnv(base: EnvMap = process.env): Promise<EnvMap> {
  const settings = await getSettingValues();
  const merged: EnvMap = { ...base };
  for (const [settingKey, envName] of Object.entries(LLM_ENV_BRIDGE)) {
    const value = settings[settingKey];
    if (value === undefined || value === null) continue;
    merged[envName] = String(value);
  }
  return merged;
}

/** Resolved LLM provider config, honouring admin overrides. */
export async function getEffectiveLlmConfig(base: EnvMap = process.env): Promise<LlmConfig> {
  return getLlmConfig(await buildLlmEnv(base));
}

/** Resolved LLM budget config, honouring admin overrides. */
export async function getEffectiveLlmBudgetConfig(base: EnvMap = process.env): Promise<LlmBudgetConfig> {
  return getLlmBudgetConfig(await buildLlmEnv(base));
}
