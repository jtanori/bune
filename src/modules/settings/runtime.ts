import "server-only";
import type { EnvMap } from "@/modules/ai-deliverables/cost-controls";
import { getLlmBudgetConfig, type LlmBudgetConfig } from "@/modules/ai-deliverables/cost-controls";
import { getLlmConfig, type LlmConfig } from "@/modules/ai-deliverables/llm-config";
import { getStoredConfiguration } from "./service";
import { resolveAdminSettings } from "./values";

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
 * Legacy aliases owned by a bridge key.
 *
 * `llm.model`/`llm.baseUrl`/`llm.apiKey` fall back to the built-in OpenAI defaults when
 * neither a stored setting nor `LLM_*` is present. Writing that fallback over the env
 * map overwrote the documented `OPENAI_MODEL`/`OPENAI_BASE_URL`/`OPENAI_API_KEY` aliases:
 * an operator running a legacy-configured provider was silently switched to
 * `gpt-4o-mini` at `api.openai.com`. This was latent while only the module *policy*
 * read the effective config; passing the resolved config to the adapter (ISS-229
 * follow-up) made it reach generation, so it is fixed here.
 */
const LEGACY_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "llm.model": ["OPENAI_MODEL"],
  "llm.baseUrl": ["OPENAI_BASE_URL"],
  // No `llm.apiKey` entry: credentials are deliberately absent from LLM_ENV_BRIDGE, so
  // there is nothing to overwrite and `LLM_API_KEY`/`OPENAI_API_KEY` pass through as-is.
};

/** The operator-set legacy alias value for this key, if any. */
function legacyAliasValue(settingKey: string, env: EnvMap): string | null {
  for (const alias of LEGACY_ALIASES[settingKey] ?? []) {
    const value = env[alias];
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return null;
}

/**
 * Build the environment map the LLM resolvers should see: real environment
 * first (so credentials and any operator-added provider extras pass through),
 * then the resolved settings laid over the administrator-controlled keys.
 *
 * Precedence is stored > env > built-in, and a *stored* value always wins. A built-in
 * fallback yields to a legacy alias the operator actually set; otherwise the fallback
 * would be indistinguishable from an explicit choice.
 */
export async function buildLlmEnv(base: EnvMap = process.env): Promise<EnvMap> {
  // Sources matter, not just values: a `fallback` is the built-in default and must not
  // overwrite an operator's legacy alias, while a `stored` or env-supplied value must.
  // Resolution runs against `base`, not `process.env`, so a caller that passes its own
  // map (tests, and any future per-tenant call) gets an answer consistent with it.
  const resolved = resolveAdminSettings({ stored: await getStoredConfiguration(), env: base });
  const merged: EnvMap = { ...base };
  for (const [settingKey, envName] of Object.entries(LLM_ENV_BRIDGE)) {
    const entry = resolved.get(settingKey);
    if (!entry || entry.value === undefined || entry.value === null) continue;
    const isBuiltInDefault = entry.source === "fallback";
    const legacyAlias =
      isBuiltInDefault && Object.hasOwn(LEGACY_ALIASES, settingKey)
        ? legacyAliasValue(settingKey, merged)
        : null;
    // A built-in default yields to the legacy alias the operator set; carry that value
    // across so the returned map is complete and every reader sees the same answer.
    merged[envName] = legacyAlias ?? String(entry.value);
  }
  return merged;
}

/** Resolved LLM provider config, honouring admin overrides. */
export async function getEffectiveLlmConfig(base: EnvMap = process.env): Promise<LlmConfig> {
  return getLlmConfig(await buildLlmEnv(base));
}

/** Resolved LLM budget config, honouring admin overrides. */
export async function getEffectiveLlmBudgetConfig(
  base: EnvMap = process.env,
): Promise<LlmBudgetConfig> {
  return getLlmBudgetConfig(await buildLlmEnv(base));
}
