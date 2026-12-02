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

function firstNonEmpty(env: EnvMap, keys: string[]): string | null {
  for (const key of keys) {
    const value = env[key];
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return null;
}

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, "");
}

function isLocalBaseUrl(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    return ["localhost", "127.0.0.1", "::1", "host.docker.internal"].includes(url.hostname);
  } catch {
    return false;
  }
}

function inferProvider(baseUrl: string): string {
  const normalized = baseUrl.toLowerCase();
  if (normalized.includes("opencode.ai")) return "opencode";
  if (normalized.includes("openrouter.ai")) return "openrouter";
  if (normalized.includes("api.groq.com")) return "groq";
  if (normalized.includes("api.together.xyz")) return "together";
  if (normalized.includes("api.mistral.ai")) return "mistral";
  if (normalized.includes("api.openai.com")) return "openai";
  if (isLocalBaseUrl(baseUrl)) return "ollama";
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
  const apiKey = firstNonEmpty(env, ["LLM_API_KEY", "OPENAI_API_KEY"]);
  const baseUrl = normalizeBaseUrl(
    firstNonEmpty(env, ["LLM_BASE_URL", "OPENAI_BASE_URL"]) || "https://api.openai.com/v1"
  );
  const model = firstNonEmpty(env, ["LLM_MODEL", "OPENAI_MODEL"]) || "gpt-4o-mini";
  const explicitProvider = firstNonEmpty(env, ["LLM_PROVIDER"]);
  const provider = explicitProvider ? explicitProvider.toLowerCase() : inferProvider(baseUrl);
  const local = isLocalBaseUrl(baseUrl);

  return {
    provider,
    baseUrl,
    apiKey,
    model,
    timeoutMs: parsePositiveInt(firstNonEmpty(env, ["LLM_TIMEOUT_MS"]), 30000),
    temperature: parseTemperature(firstNonEmpty(env, ["LLM_TEMPERATURE"]), 0.3),
    responseFormat: parseResponseFormat(firstNonEmpty(env, ["LLM_RESPONSE_FORMAT"])),
    authScheme: parseAuthScheme(firstNonEmpty(env, ["LLM_AUTH_SCHEME"])),
    requiresApiKey: !local,
    isConfigured: Boolean(apiKey) || local,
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
  env: EnvMap = process.env
): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };

  if (config.apiKey && config.authScheme === "bearer") headers.Authorization = "Bearer " + config.apiKey;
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
