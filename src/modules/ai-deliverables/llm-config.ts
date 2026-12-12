import { isLocalProviderUrl, resolveProviderCredentialState } from "./local-endpoint";

export type LlmResponseFormat = "auto" | "json_schema" | "json_object" | "none";
export type LlmAuthScheme = "bearer" | "api-key" | "none";

export interface LlmConfig {
  provider: string;
  baseUrl: string;
  apiKey: string | null;
  model: string;
  timeoutMs: number;
  temperature: number;
  responseFormat: LlmResponseFormat;
  authScheme: LlmAuthScheme;
  requiresApiKey: boolean;
  isConfigured: boolean;
}

type EnvMap = Record<string, string | undefined>;

export interface EnvValueSource {
  /** The configured value, or `null` when every alias is blank. */
  value: string | null;
  /** The variable that supplied it - not simply the first name in the list. */
  key: string | null;
}

/**
 * The first non-blank variable among `keys`, together with its name.
 *
 * Callers need the name, not just the value: a release check must say "LLM_API_KEY is
 * unset" only when the legacy `OPENAI_API_KEY` alias is unset too. Reporting the first
 * name in the list made the audit refuse a configuration the resolver accepts.
 */
export function envValueSource(env: EnvMap, keys: string[]): EnvValueSource {
  for (const key of keys) {
    const value = env[key];
    if (typeof value === "string" && value.trim().length > 0) return { value: value.trim(), key };
  }
  return { value: null, key: null };
}

function firstNonEmpty(env: EnvMap, keys: string[]): string | null {
  return envValueSource(env, keys).value;
}

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, "");
}

/**
 * Provider label for a base URL, derived from the URL alone.
 *
 * The label is cosmetic - it names the provider in diagnostics and in the adapter's
 * `providerName` - and it must never influence the credential decision, which is
 * `isLocalProviderUrl`'s job. Deriving it from the URL keeps it honest: an
 * `OPENAI_BASE_URL` pointing at a self-hosted server is *not* "openai", and a label
 * inferred from a variable name would have described it as such.
 */
function inferProvider(baseUrl: string): string {
  const normalized = baseUrl.toLowerCase();
  if (normalized.includes("opencode.ai")) return "opencode";
  if (normalized.includes("openrouter.ai")) return "openrouter";
  if (normalized.includes("api.groq.com")) return "groq";
  if (normalized.includes("api.together.xyz")) return "together";
  if (normalized.includes("api.mistral.ai")) return "mistral";
  if (normalized.includes("api.openai.com")) return "openai";
  if (isLocalProviderUrl(baseUrl)) return "ollama";
  return "custom";
}

function parsePositiveInt(value: string | null, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseTemperature(value: string | null, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(2, Math.max(0, parsed));
}

function parseResponseFormat(value: string | null): LlmResponseFormat {
  return value === "json_schema" || value === "json_object" || value === "none" || value === "auto"
    ? value
    : "auto";
}

function parseAuthScheme(value: string | null): LlmAuthScheme {
  return value === "bearer" || value === "api-key" || value === "none" ? value : "bearer";
}

export function getLlmConfig(env: EnvMap = process.env): LlmConfig {
  // Both alias pairs are read independently, which is the documented arrangement: a
  // `LLM_*` value and a legacy `OPENAI_*` value are interchangeable for the same slot.
  // (An earlier draft paired the key to the URL by provenance; that broke
  // `OPENAI_BASE_URL` + `LLM_API_KEY`, a supported combination.)
  const baseUrl = normalizeBaseUrl(
    firstNonEmpty(env, ["LLM_BASE_URL", "OPENAI_BASE_URL"]) || "https://api.openai.com/v1",
  );
  const apiKey = firstNonEmpty(env, ["LLM_API_KEY", "OPENAI_API_KEY"]);
  const model = firstNonEmpty(env, ["LLM_MODEL", "OPENAI_MODEL"]) || "gpt-4o-mini";
  const explicitProvider = firstNonEmpty(env, ["LLM_PROVIDER"]);
  const provider = explicitProvider ? explicitProvider.toLowerCase() : inferProvider(baseUrl);
  const authScheme = parseAuthScheme(firstNonEmpty(env, ["LLM_AUTH_SCHEME"]));

  // ISS-229: one credential decision for every caller — this module, the module
  // policy, the adapter constructor and `/api/ready`. The rule is main's:
  // `Boolean(apiKey) || isLocal`, now expressed once instead of twice with a regex and
  // a hostname list that disagreed.
  const credential = resolveProviderCredentialState({ baseUrl, apiKey });

  return {
    provider,
    baseUrl,
    apiKey,
    model,
    timeoutMs: parsePositiveInt(firstNonEmpty(env, ["LLM_TIMEOUT_MS"]), 30000),
    temperature: parseTemperature(firstNonEmpty(env, ["LLM_TEMPERATURE"]), 0.3),
    responseFormat: parseResponseFormat(firstNonEmpty(env, ["LLM_RESPONSE_FORMAT"])),
    authScheme,
    requiresApiKey: credential.requiresApiKey,
    isConfigured: credential.isConfigured,
  };
}

export function getLlmChatCompletionsUrl(config: LlmConfig): string {
  return config.baseUrl + "/chat/completions";
}

export function getLlmModelsUrl(config: LlmConfig): string {
  return config.baseUrl + "/models";
}

function parseExtraHeaders(env: EnvMap): Record<string, string> {
  const raw = firstNonEmpty(env, ["LLM_EXTRA_HEADERS_JSON"]);
  if (!raw) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("LLM_EXTRA_HEADERS_JSON must be valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("LLM_EXTRA_HEADERS_JSON must be a JSON object");
  }

  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value === "string" && key.trim().length > 0) headers[key] = value;
  }
  return headers;
}

export function buildLlmHeaders(
  config: LlmConfig,
  env: EnvMap = process.env,
): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };

  if (config.apiKey && config.authScheme === "bearer")
    headers.Authorization = "Bearer " + config.apiKey;
  if (config.apiKey && config.authScheme === "api-key") headers["api-key"] = config.apiKey;

  if (config.provider === "openrouter") {
    const referer = firstNonEmpty(env, ["LLM_HTTP_REFERER", "APP_URL"]);
    const title = firstNonEmpty(env, ["LLM_APP_NAME"]);
    if (referer) headers["HTTP-Referer"] = referer;
    if (title) headers["X-Title"] = title;
  }

  return { ...headers, ...parseExtraHeaders(env) };
}

export function describeLlmConfigForDiagnostics(config: LlmConfig): {
  provider: string;
  model: string;
  baseUrl: string;
  status: "configured" | "not_configured";
} {
  return {
    provider: config.provider,
    model: config.model,
    baseUrl: config.baseUrl,
    status: config.isConfigured ? "configured" : "not_configured",
  };
}
