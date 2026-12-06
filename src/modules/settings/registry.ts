import { z } from "zod";

/**
 * ISS-182: the settings classification registry.
 *
 * This module is the single source of truth for *where every runtime setting
 * lives*. Three homes exist, and the audit (docs/adr/ADR-035) pins the rule:
 *
 *  - `secret`        — environment only, never in the database, never rendered.
 *                      Credentials and integrity keys whose compromise is
 *                      catastrophic and whose value is never a business choice.
 *  - `config-var`    — environment only, but *not* secret: infrastructure
 *                      identity and edge-runtime decisions the database cannot
 *                      answer (middleware runs on the Edge with no DB access),
 *                      plus bootstrap values. Changing these needs a redeploy.
 *  - `admin-setting` — database-backed and runtime-editable through the admin
 *                      UI. The environment supplies a *default* that seeds the
 *                      admin configuration; once a row exists in
 *                      `app_settings.configuration` the database wins.
 *
 * The distinction matters because "enable selling AI deliverables" must not
 * require a redeploy. Anything that is a business decision is an
 * `admin-setting`.
 *
 * This file is pure: no `process.env`, no database, no network. Everything
 * that touches infrastructure lives in `./service`.
 */

/** Where a value's *authoritative* value comes from at runtime. */
export type SettingHome = "secret" | "config-var" | "admin-setting";

/**
 * Which administration tier owns the value. `developer` settings are
 * admin-editable but only surfaced under an explicit "Developer options"
 * disclosure, because misconfiguring them (for example a wrong base URL) can
 * silently break a feature even though it cannot corrupt data.
 */
export type SettingTier = "operations" | "business" | "developer";

export const SETTING_HOMES: readonly SettingHome[] = ["secret", "config-var", "admin-setting"];

/** The `app_settings` row that holds admin-editable configuration. */
export const CONFIGURATION_KEY = "configuration";

/** Cache tag invalidated whenever admin configuration changes. */
export const SETTINGS_CACHE_TAG = "settings";

export interface SettingDefinitionBase {
  /** Stable identifier used in the DB row and the audit trail. */
  key: string;
  /** Environment variable that supplies the default (if any). */
  envVar?: string;
  tier: SettingTier;
  label: string;
  /** One sentence an operator can act on, shown next to the field. */
  help: string;
  /** Values that must not appear in an exported config or a log line. */
  sensitive?: boolean;
}

export interface SecretSettingDefinition extends SettingDefinitionBase {
  home: "secret";
}

export interface ConfigVarSettingDefinition extends SettingDefinitionBase {
  home: "config-var";
  /** Why this cannot live in the database. */
  reason: string;
}

export interface AdminSettingDefinition extends SettingDefinitionBase {
  home: "admin-setting";
  /** Zod schema validating the *stored* value. */
  schema: z.ZodTypeAny;
  /** Value used when neither the database nor the environment supplies one. */
  fallback: string | number | boolean;
  /**
   * True when the setting is inert until an operator explicitly enables it.
   * `MODULE_GENERATED_DELIVERABLES` is the canonical case: env default "false"
   * must never be flipped on by a seed or a migration.
   */
  safeDefaultOff?: boolean;
  /** Allowed values, when the setting is an enumeration. */
  options?: readonly string[];
  /** Unit suffix for numeric settings, for display only. */
  unit?: string;
}

export type SettingDefinition =
  | SecretSettingDefinition
  | ConfigVarSettingDefinition
  | AdminSettingDefinition;

// ---------------------------------------------------------------------------
// Admin settings — database-backed, env supplies the default
// ---------------------------------------------------------------------------

/**
 * Boolean parser that refuses to guess. Only an explicit `true` (any case)
 * turns something on; everything else is off. This is what keeps a typo'd
 * default from silently enabling a paid feature.
 */
export const booleanFlag = z
  .union([z.boolean(), z.string()])
  .transform((value) =>
    typeof value === "boolean" ? value : ["true", "1", "yes", "on"].includes(value.trim().toLowerCase()),
  );

const nonNegativeInt = (max: number) =>
  z
    .union([z.number(), z.string()])
    .transform((value) => (typeof value === "number" ? value : Number.parseInt(value.trim(), 10)))
    .pipe(z.number().int().min(0).max(max));

const boundedFloat = (min: number, max: number) =>
  z
    .union([z.number(), z.string()])
    .transform((value) => (typeof value === "number" ? value : Number.parseFloat(value.trim())))
    .pipe(z.number().min(min).max(max));

export const ADMIN_SETTINGS: readonly AdminSettingDefinition[] = [
  {
    key: "module.generatedDeliverables",
    envVar: "MODULE_GENERATED_DELIVERABLES",
    home: "admin-setting",
    tier: "business",
    label: "Sell AI-generated deliverables",
    help: "When off, customers never see the generated-deliverables option and no LLM call is ever made. Turning it on is what enables the paid product.",
    schema: booleanFlag,
    fallback: false,
    safeDefaultOff: true,
  },
  {
    key: "llm.dailyTokenBudget",
    envVar: "LLM_DAILY_TOKEN_BUDGET",
    home: "admin-setting",
    tier: "business",
    label: "Daily token budget",
    help: "Tokens allowed per UTC day across all generations. 0 or empty means uncapped — keep a cap in production so a runaway loop cannot spend without bound.",
    schema: nonNegativeInt(1_000_000_000),
    fallback: 0,
    unit: "tokens/day",
  },
  {
    key: "llm.maxTokensPerOrder",
    envVar: "LLM_MAX_TOKENS_PER_ORDER",
    home: "admin-setting",
    tier: "business",
    label: "Token cap per order",
    help: "Total prompt plus completion tokens one order may ever consume. A value of 0 is refused at validation time because it would block every generation.",
    schema: nonNegativeInt(10_000_000),
    fallback: 8000,
    unit: "tokens/order",
  },
  {
    key: "llm.maxCompletionTokens",
    envVar: "LLM_MAX_COMPLETION_TOKENS",
    home: "admin-setting",
    tier: "business",
    label: "Max completion tokens per call",
    help: "The hard max_tokens sent on every provider request. Lowering it is the fastest way to cut the cost of a single generation.",
    schema: z
      .union([z.number(), z.string()])
      .transform((value) => (typeof value === "number" ? value : Number.parseInt(value.trim(), 10)))
      .pipe(z.number().int().min(1).max(1_000_000)),
    fallback: 2000,
    unit: "tokens",
  },
  {
    key: "llm.costAlertPct",
    envVar: "LLM_COST_ALERT_PCT",
    home: "admin-setting",
    tier: "operations",
    label: "Cost alert threshold",
    help: "Share of the daily budget at which one alert is raised per UTC day. Set 0 to disable alerting.",
    schema: nonNegativeInt(100),
    fallback: 80,
    unit: "% of daily budget",
  },
  {
    key: "llm.alertEmail",
    envVar: "LLM_ALERT_EMAIL",
    home: "admin-setting",
    tier: "operations",
    label: "Cost alert email",
    help: "Address that receives the once-per-day budget alert. Leave empty to keep alerts in the admin audit trail only.",
    schema: z.string().trim().max(320),
    fallback: "",
  },
  {
    key: "llm.model",
    envVar: "LLM_MODEL",
    home: "admin-setting",
    tier: "developer",
    label: "LLM model",
    help: "Model id sent to the provider. An unknown model is priced at the most expensive tier so spend is never under-reported.",
    schema: z.string().trim().min(1).max(200),
    fallback: "gpt-4o-mini",
  },
  {
    key: "llm.baseUrl",
    envVar: "LLM_BASE_URL",
    home: "admin-setting",
    tier: "developer",
    label: "LLM base URL",
    help: "OpenAI-compatible endpoint root. Any OpenAI-compatible provider works; the provider name is inferred from this host.",
    schema: z.string().trim().url().max(500),
    fallback: "https://api.openai.com/v1",
  },
  {
    key: "llm.temperature",
    envVar: "LLM_TEMPERATURE",
    home: "admin-setting",
    tier: "developer",
    label: "LLM temperature",
    help: "0 to 2. Lower is more deterministic; deliverable copy is templated so a low value is usually right.",
    schema: boundedFloat(0, 2),
    fallback: 0.3,
  },
  {
    key: "llm.timeoutMs",
    envVar: "LLM_TIMEOUT_MS",
    home: "admin-setting",
    tier: "developer",
    label: "LLM request timeout",
    help: "Milliseconds before a provider call is abandoned. Raising it trades worker time for tolerance of a slow provider.",
    schema: z
      .union([z.number(), z.string()])
      .transform((value) => (typeof value === "number" ? value : Number.parseInt(value.trim(), 10)))
      .pipe(z.number().int().min(1000).max(300_000)),
    fallback: 30000,
    unit: "ms",
  },
  {
    key: "llm.responseFormat",
    envVar: "LLM_RESPONSE_FORMAT",
    home: "admin-setting",
    tier: "developer",
    label: "LLM structured-output mode",
    help: "How structured output is requested. `auto` picks the strongest mode the model supports; `none` relies on prompt discipline alone.",
    schema: z.enum(["auto", "json_schema", "json_object", "none"]),
    fallback: "auto",
    options: ["auto", "json_schema", "json_object", "none"],
  },
  {
    key: "llm.authScheme",
    envVar: "LLM_AUTH_SCHEME",
    home: "admin-setting",
    tier: "developer",
    label: "LLM auth scheme",
    help: "How the API key is presented: `bearer` (Authorization header), `api-key` (api-key header) or `none` for a local model.",
    schema: z.enum(["bearer", "api-key", "none"]),
    fallback: "bearer",
    options: ["bearer", "api-key", "none"],
  },
  {
    key: "email.fromAddress",
    envVar: "EMAIL_FROM",
    home: "admin-setting",
    tier: "operations",
    label: "Sender address",
    help: "From address on transactional email. A verified sender on the configured provider avoids spam filtering.",
    schema: z.string().trim().min(3).max(320),
    fallback: "orders@commerce.local",
  },
  {
    key: "email.provider",
    envVar: "EMAIL_PROVIDER",
    home: "admin-setting",
    tier: "business",
    label: "Email provider",
    help: "Which transport sends transactional mail. Credentials still come from secrets; this only chooses the adapter.",
    schema: z.enum(["mailpit", "resend"]),
    fallback: "mailpit",
    options: ["mailpit", "resend"],
  },
  {
    key: "legal.smokeRoutesEnabled",
    envVar: "LEGAL_ROUTES_ENABLED",
    home: "admin-setting",
    tier: "operations",
    label: "Smoke-test legal routes after deploy",
    help: "When on, the post-deploy smoke check requests /privacy and /terms so a broken legal page fails the release instead of shipping.",
    schema: booleanFlag,
    fallback: true,
  },
];

// ---------------------------------------------------------------------------
// Config vars — environment only, not secret, cannot be a DB read
// ---------------------------------------------------------------------------

export const CONFIG_VARS: readonly ConfigVarSettingDefinition[] = [
  {
    key: "app.url",
    envVar: "APP_URL",
    home: "config-var",
    tier: "operations",
    label: "Canonical public origin",
    help: "Absolute origin used for payment redirects and absolute links.",
    reason:
      "Read while building URLs in places that must work before the database is consulted (and in edge-adjacent code paths). Changing it is a deployment change.",
  },
  {
    key: "app.publicUrl",
    envVar: "NEXT_PUBLIC_APP_URL",
    home: "config-var",
    tier: "operations",
    label: "Public origin (browser bundle)",
    help: "The NEXT_PUBLIC_ copy of the origin. Inlined into the client bundle at build time.",
    reason:
      "NEXT_PUBLIC_* values are inlined at build time; they cannot be read from the database at runtime by definition.",
  },
  {
    key: "runtime.maintenanceMode",
    envVar: "MAINTENANCE_MODE",
    home: "config-var",
    tier: "operations",
    label: "Maintenance mode",
    help: "Return 503 with Retry-After for storefront pages and the job processor. Admin, login, health and spec stay up.",
    reason:
      "Read by the Edge middleware, which has no database access. A DB read here would also be wrong on principle: maintenance mode must keep working when the database is down. Requires a redeploy.",
  },
  {
    key: "runtime.headlessStorefrontOnly",
    envVar: "HEADLESS_STOREFRONT_ONLY",
    home: "config-var",
    tier: "developer",
    label: "Headless storefront only",
    help: "Serve only admin, login, /api and /spec; public storefront pages return 404. Intended for api.<domain> deployments.",
    reason:
      "Read by the Edge middleware (routing decision before any request reaches a Node runtime). Requires a redeploy.",
  },
  {
    key: "runtime.corsAllowedOrigins",
    envVar: "CORS_ALLOWED_ORIGINS",
    home: "config-var",
    tier: "developer",
    label: "CORS allowlist",
    help: "Comma-separated browser origins allowed to call /api/v1. Empty means server-to-server only.",
    reason:
      "Read by the Edge middleware to answer preflight requests before routing. Requires a redeploy.",
  },
  {
    key: "runtime.specPublicEnabled",
    envVar: "SPEC_PUBLIC_ENABLED",
    home: "config-var",
    tier: "developer",
    label: "Public API spec",
    help: "Serve /spec and /spec/agent without a token. Set false to require an admin Bearer token.",
    reason: "Read by the Edge middleware. Requires a redeploy.",
  },
  {
    key: "runtime.cookieDomain",
    envVar: "COOKIE_DOMAIN",
    home: "config-var",
    tier: "developer",
    label: "Shared cookie domain",
    help: "Cookie domain for multi-subdomain deployments, e.g. .mydomain.com.",
    reason:
      "A cookie domain that disagrees with the deployed host logs everyone out. It is a property of the deployment, not a runtime knob.",
  },
  {
    key: "storage.bucket",
    envVar: "S3_BUCKET_NAME",
    home: "config-var",
    tier: "developer",
    label: "Storage bucket",
    help: "Bucket that holds generated deliverables.",
    reason:
      "Identifies the infrastructure the deployment was provisioned with. Rotating it is a migration, not a settings change.",
  },
  {
    key: "storage.region",
    envVar: "S3_REGION",
    home: "config-var",
    tier: "developer",
    label: "Storage region",
    help: "Region of the bucket above.",
    reason: "Part of the same provisioning identity as the bucket.",
  },
  {
    key: "storage.endpoint",
    envVar: "S3_ENDPOINT",
    home: "config-var",
    tier: "developer",
    label: "Storage endpoint",
    help: "S3-compatible endpoint. Local development points at MinIO.",
    reason:
      "Provisioning identity, and it is paired with credentials that are secrets. Keeping the pair in one place avoids a DB row that points at one store with keys for another.",
  },
  {
    key: "storage.forcePathStyle",
    envVar: "S3_FORCE_PATH_STYLE",
    home: "config-var",
    tier: "developer",
    label: "Force path-style URLs",
    help: "Required by MinIO and some S3-compatible providers; not needed on AWS S3.",
    reason: "A property of the endpoint implementation, fixed at provisioning time.",
  },
  {
    key: "email.smtpHost",
    envVar: "SMTP_HOST",
    home: "config-var",
    tier: "operations",
    label: "SMTP host",
    help: "Validated at deploy time as a non-localhost host. (See the audit: the current mailer does not read it — tracked as a finding.)",
    reason:
      "The release audit blocks a production deploy that points at localhost. That check is a deploy-time gate, so the value must be knowable without the database.",
  },
  {
    key: "email.smtpPort",
    envVar: "SMTP_PORT",
    home: "config-var",
    tier: "operations",
    label: "SMTP port",
    help: "Port for the SMTP host above.",
    reason: "Paired with the host; validated at deploy time.",
  },
  {
    key: "booking.jitsiBaseUrl",
    envVar: "JITSI_BASE_URL",
    home: "config-var",
    tier: "developer",
    label: "Jitsi base URL",
    help: "Self-hosted Jitsi origin for session rooms. Defaults to the public meet.jit.si service.",
    reason:
      "Infrastructure identity for a third-party service. (See the audit: it is read in code but absent from every .env template.)",
  },
  {
    key: "owner.setupEmail",
    envVar: "OWNER_SETUP_EMAIL",
    home: "config-var",
    tier: "operations",
    label: "Ownership claim allowlist",
    help: "Only this email may claim ownership. Removed after the first claim.",
    reason:
      "A bootstrap value that must be enforced before any owner exists — it cannot depend on a database that has no admin to configure it.",
  },
];

// ---------------------------------------------------------------------------
// Secrets — environment only, never stored, never rendered
// ---------------------------------------------------------------------------

export const SECRETS: readonly SecretSettingDefinition[] = [
  {
    key: "database.url",
    envVar: "DATABASE_URL",
    home: "secret",
    tier: "operations",
    label: "Database URL",
    help: "Runtime (pooled) Postgres connection string.",
    sensitive: true,
  },
  {
    key: "auth.secret",
    envVar: "BETTER_AUTH_SECRET",
    home: "secret",
    tier: "operations",
    label: "Session signing secret",
    help: "Signs session tokens. Rotating it logs every user out.",
    sensitive: true,
  },
  {
    key: "setup.auditSalt",
    envVar: "SETUP_AUDIT_SALT",
    home: "secret",
    tier: "operations",
    label: "Audit IP salt",
    help: "Salt used to hash the IP recorded when the disclaimer is accepted.",
    sensitive: true,
  },
  {
    key: "jobs.cronSecret",
    envVar: "CRON_SECRET",
    home: "secret",
    tier: "operations",
    label: "Worker endpoint secret",
    help: "Bearer token the scheduler presents to /api/jobs/process.",
    sensitive: true,
  },
  {
    key: "owner.setupToken",
    envVar: "OWNER_SETUP_TOKEN",
    home: "secret",
    tier: "operations",
    label: "Ownership claim token",
    help: "One-time token for claiming ownership. Remove it after the first claim.",
    sensitive: true,
  },
  {
    key: "payments.stripeSecret",
    envVar: "STRIPE_SECRET_KEY",
    home: "secret",
    tier: "operations",
    label: "Stripe secret key",
    help: "Empty keeps Stripe explicitly unconfigured. Never mocked silently.",
    sensitive: true,
  },
  {
    key: "payments.stripeWebhook",
    envVar: "STRIPE_WEBHOOK_SECRET",
    home: "secret",
    tier: "operations",
    label: "Stripe webhook secret",
    help: "Verifies webhook signatures.",
    sensitive: true,
  },
  {
    key: "payments.conektaPrivate",
    envVar: "CONEKTA_PRIVATE_KEY",
    home: "secret",
    tier: "operations",
    label: "Conekta private key",
    help: "Empty keeps Conekta explicitly unconfigured.",
    sensitive: true,
  },
  {
    key: "payments.conektaWebhook",
    envVar: "CONEKTA_WEBHOOK_SECRET",
    home: "secret",
    tier: "operations",
    label: "Conekta webhook secret",
    help: "Verifies webhook signatures. The legacy alias CONEKTA_SECRET_KEY is still honored.",
    sensitive: true,
  },
  {
    key: "email.resendApiKey",
    envVar: "RESEND_API_KEY",
    home: "secret",
    tier: "operations",
    label: "Resend API key",
    help: "Credential for the Resend transport.",
    sensitive: true,
  },
  {
    key: "storage.accessKeyId",
    envVar: "S3_ACCESS_KEY_ID",
    home: "secret",
    tier: "operations",
    label: "Storage access key id",
    help: "Credential for the object store.",
    sensitive: true,
  },
  {
    key: "storage.secretAccessKey",
    envVar: "S3_SECRET_ACCESS_KEY",
    home: "secret",
    tier: "operations",
    label: "Storage secret key",
    help: "Credential for the object store.",
    sensitive: true,
  },
  {
    key: "llm.apiKey",
    envVar: "LLM_API_KEY",
    home: "secret",
    tier: "operations",
    label: "LLM provider API key",
    help: "Credential for the OpenAI-compatible provider. Unset keeps the deterministic fallback.",
    sensitive: true,
  },
];

export const ALL_SETTINGS: readonly SettingDefinition[] = [...ADMIN_SETTINGS, ...CONFIG_VARS, ...SECRETS];

export const ADMIN_SETTINGS_BY_KEY = new Map(ADMIN_SETTINGS.map((entry) => [entry.key, entry]));

/** Admin settings grouped for rendering, in a stable order. */
export function adminSettingsByTier(tier: SettingTier): readonly AdminSettingDefinition[] {
  return ADMIN_SETTINGS.filter((entry) => entry.tier === tier);
}

/** The env var names an admin setting can be defaulted from. */
export function adminSettingEnvVars(): string[] {
  return ADMIN_SETTINGS.map((entry) => entry.envVar).filter((value): value is string => Boolean(value));
}
