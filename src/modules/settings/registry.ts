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
  /**
   * i18n key under the `Settings` namespace, or `null` where the definition is
   * never rendered. Keys, not text: operator copy is translated (ADR-034).
   * The catalog must use *flat* keys (`"Settings.llmModelLabel"`) because a
   * dotted setting key would make next-intl read `llm` as a namespace object
   * and fail to resolve the leaf.
   */
  labelKey: string | null;
  /** i18n key for the guidance sentence shown beside the field. */
  helpKey: string | null;
  /** Values that must not appear in an exported config or a log line. */
  sensitive?: boolean;
}

export interface SecretSettingDefinition extends SettingDefinitionBase {
  home: "secret";
}

export interface ConfigVarSettingDefinition extends SettingDefinitionBase {
  home: "config-var";
  /**
   * Why this cannot live in the database. Architecture rationale for the
   * settings audit, never rendered to an operator, so intentionally untranslated.
   */
  reason?: string;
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
  SecretSettingDefinition | ConfigVarSettingDefinition | AdminSettingDefinition;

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
    typeof value === "boolean"
      ? value
      : ["true", "1", "yes", "on"].includes(value.trim().toLowerCase()),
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

/** Shared by both locales. An explicit value can clear a pin through the scalar settings form. */
export const HERO_PRODUCT_KEY = "storefront.heroProductId";
export const heroProductSchema = z.union([z.literal("auto"), z.uuid().toLowerCase()]);

export const ADMIN_SETTINGS: readonly AdminSettingDefinition[] = [
  {
    key: HERO_PRODUCT_KEY,
    tier: "business",
    home: "admin-setting",
    labelKey: "Settings.heroProductLabel",
    helpKey: "Settings.heroProductHelp",
    schema: heroProductSchema,
    fallback: "auto",
  },
  {
    key: "module.generatedDeliverables",
    envVar: "MODULE_GENERATED_DELIVERABLES",
    home: "admin-setting",
    tier: "business",
    labelKey: "Settings.moduleGeneratedDeliverablesLabel",
    helpKey: "Settings.moduleGeneratedDeliverablesHelp",
    schema: booleanFlag,
    fallback: false,
    safeDefaultOff: true,
  },
  {
    key: "llm.dailyTokenBudget",
    envVar: "LLM_DAILY_TOKEN_BUDGET",
    home: "admin-setting",
    tier: "business",
    labelKey: "Settings.llmDailyTokenBudgetLabel",
    helpKey: "Settings.llmDailyTokenBudgetHelp",
    schema: nonNegativeInt(1_000_000_000),
    fallback: 0,
    unit: "tokens/day",
  },
  {
    key: "llm.maxTokensPerOrder",
    envVar: "LLM_MAX_TOKENS_PER_ORDER",
    home: "admin-setting",
    tier: "business",
    labelKey: "Settings.llmMaxTokensPerOrderLabel",
    helpKey: "Settings.llmMaxTokensPerOrderHelp",
    schema: nonNegativeInt(10_000_000),
    fallback: 8000,
    unit: "tokens/order",
  },
  {
    key: "llm.maxCompletionTokens",
    envVar: "LLM_MAX_COMPLETION_TOKENS",
    home: "admin-setting",
    tier: "business",
    labelKey: "Settings.llmMaxCompletionTokensLabel",
    helpKey: "Settings.llmMaxCompletionTokensHelp",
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
    labelKey: "Settings.llmCostAlertPctLabel",
    helpKey: "Settings.llmCostAlertPctHelp",
    schema: nonNegativeInt(100),
    fallback: 80,
    unit: "% of daily budget",
  },
  {
    // ISS-229 follow-up: nothing reads this. `recordDailyCostAlertOnce` writes one
    // `admin_audit_log` row per UTC day plus a `console.warn`, and never touches an
    // email transport; the key is also absent from `LLM_ENV_BRIDGE` in
    // `settings/runtime.ts`, so the value cannot even reach a resolver.
    //
    // It stays a setting rather than being deleted because the field is the natural
    // home for outbound alerting the day it exists, and because removing it would
    // drop whatever an operator has already stored. The label says "not sent yet"
    // and the help text says "recorded only" so the UI cannot imply otherwise.
    // Deleting it is the honest end state once the wiring lands, or once the owner
    // decides outbound cost alerting is not part of the product.
    key: "llm.alertEmail",
    envVar: "LLM_ALERT_EMAIL",
    home: "admin-setting",
    tier: "operations",
    labelKey: "Settings.llmAlertEmailLabel",
    helpKey: "Settings.llmAlertEmailHelp",
    schema: z.string().trim().max(320),
    fallback: "",
  },
  {
    key: "llm.model",
    envVar: "LLM_MODEL",
    home: "admin-setting",
    tier: "developer",
    labelKey: "Settings.llmModelLabel",
    helpKey: "Settings.llmModelHelp",
    schema: z.string().trim().min(1).max(200),
    fallback: "gpt-4o-mini",
  },
  {
    key: "llm.baseUrl",
    envVar: "LLM_BASE_URL",
    home: "admin-setting",
    tier: "developer",
    labelKey: "Settings.llmBaseUrlLabel",
    helpKey: "Settings.llmBaseUrlHelp",
    schema: z.string().trim().url().max(500),
    fallback: "https://api.openai.com/v1",
  },
  {
    key: "llm.temperature",
    envVar: "LLM_TEMPERATURE",
    home: "admin-setting",
    tier: "developer",
    labelKey: "Settings.llmTemperatureLabel",
    helpKey: "Settings.llmTemperatureHelp",
    schema: boundedFloat(0, 2),
    fallback: 0.3,
  },
  {
    key: "llm.timeoutMs",
    envVar: "LLM_TIMEOUT_MS",
    home: "admin-setting",
    tier: "developer",
    labelKey: "Settings.llmTimeoutMsLabel",
    helpKey: "Settings.llmTimeoutMsHelp",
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
    labelKey: "Settings.llmResponseFormatLabel",
    helpKey: "Settings.llmResponseFormatHelp",
    schema: z.enum(["auto", "json_schema", "json_object", "none"]),
    fallback: "auto",
    options: ["auto", "json_schema", "json_object", "none"],
  },
  {
    key: "llm.authScheme",
    envVar: "LLM_AUTH_SCHEME",
    home: "admin-setting",
    tier: "developer",
    labelKey: "Settings.llmAuthSchemeLabel",
    helpKey: "Settings.llmAuthSchemeHelp",
    schema: z.enum(["bearer", "api-key", "none"]),
    fallback: "bearer",
    options: ["bearer", "api-key", "none"],
  },
  {
    key: "email.fromAddress",
    envVar: "EMAIL_FROM",
    home: "admin-setting",
    tier: "operations",
    labelKey: "Settings.emailFromAddressLabel",
    helpKey: "Settings.emailFromAddressHelp",
    schema: z.string().trim().min(3).max(320),
    fallback: "orders@commerce.local",
  },
  {
    key: "legal.smokeRoutesEnabled",
    envVar: "LEGAL_ROUTES_ENABLED",
    home: "admin-setting",
    tier: "operations",
    labelKey: "Settings.legalSmokeRoutesEnabledLabel",
    helpKey: "Settings.legalSmokeRoutesEnabledHelp",
    schema: booleanFlag,
    fallback: true,
  },
];

// ---------------------------------------------------------------------------
// Config vars — environment only, not secret, cannot be a DB read
// ---------------------------------------------------------------------------

export const CONFIG_VARS: readonly ConfigVarSettingDefinition[] = [
  {
    key: "theme.packs",
    envVar: "THEME_PACKS",
    home: "config-var",
    tier: "developer",
    labelKey: null,
    helpKey: null,
    reason:
      "Select bundled presets and slot overrides once per deployment, including the DB-free status shell.",
  },
  {
    // ISS-127 / ADR-036: the transport is a deployment property, not a business
    // policy. It decides which third party sees customer mail and cannot be
    // validated without a key an admin form must never render, so it lives in
    // the environment beside `RESEND_API_KEY` rather than in `app_settings`.
    // The value is read by `modules/email/transport.ts`, which the release gate
    // calls with the same arguments — one rule, two consumers.
    key: "email.provider",
    envVar: "EMAIL_PROVIDER",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    reason:
      "Transport selection is shared with the release gate and must be known " +
      "before a database is reachable; an admin-editable copy would let the UI " +
      "and the gate disagree about what production does (G-S04).",
  },
  {
    // ISS-163: an operator gate, not a business policy. Dry-run is the default;
    // enforcement needs owner sign-off and evidence, so it cannot be an
    // admin-editable field.
    key: "privacy.retentionMode",
    envVar: "RETENTION_MODE",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    reason:
      "Read by the daily maintenance job and the retention CLI. Dry-run is the " +
      "default; enforcement is an explicit deployment decision with sign-off.",
  },
  {
    key: "privacy.retentionBatchSize",
    envVar: "RETENTION_BATCH_SIZE",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    reason:
      "Bounds one retention pass per table; a deployment concern that should " +
      "not be changed from an admin form mid-run.",
  },
  {
    // ISS-163: the append-only audit guard makes the purge a separate,
    // elevated maintenance action, never part of the daily runtime job.
    key: "privacy.retentionAuditPurge",
    envVar: "RETENTION_AUDIT_PURGE",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    reason:
      "Read only by the operator retention CLI. Purges 2-year-old audit rows; " +
      "requires an elevated maintenance credential and the explicit flag.",
  },
  {
    key: "orders.proofTtlSeconds",
    envVar: "ORDER_PROOF_TTL_SECONDS",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    reason:
      "Read synchronously by issueOrderProof/verifyOrderProof, which are pure " +
      "functions used on every guest order page and must not gain a database " +
      "round-trip. Promoting it to an admin setting means making that pair async " +
      "and resolving the value at the call sites; until then it stays a config " +
      "var rather than a rendered field that would not take effect.",
  },
  {
    // ISS-212: migration switch, not policy. It is read on every session
    // verification and flipping it is a one-way deployment decision, so it
    // belongs in the environment rather than an admin form an operator could
    // toggle mid-session.
    key: "auth.sessionLegacyAccept",
    envVar: "SESSION_TOKEN_LEGACY_ACCEPT",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "app.url",
    envVar: "APP_URL",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "app.publicUrl",
    envVar: "NEXT_PUBLIC_APP_URL",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "runtime.maintenanceMode",
    envVar: "MAINTENANCE_MODE",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "runtime.headlessStorefrontOnly",
    envVar: "HEADLESS_STOREFRONT_ONLY",
    home: "config-var",
    tier: "developer",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "runtime.corsAllowedOrigins",
    envVar: "CORS_ALLOWED_ORIGINS",
    home: "config-var",
    tier: "developer",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "runtime.specPublicEnabled",
    envVar: "SPEC_PUBLIC_ENABLED",
    home: "config-var",
    tier: "developer",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "runtime.cookieDomain",
    envVar: "COOKIE_DOMAIN",
    home: "config-var",
    tier: "developer",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "storage.bucket",
    envVar: "S3_BUCKET_NAME",
    home: "config-var",
    tier: "developer",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "storage.region",
    envVar: "S3_REGION",
    home: "config-var",
    tier: "developer",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "storage.endpoint",
    envVar: "S3_ENDPOINT",
    home: "config-var",
    tier: "developer",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "storage.forcePathStyle",
    envVar: "S3_FORCE_PATH_STYLE",
    home: "config-var",
    tier: "developer",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "email.smtpHost",
    envVar: "SMTP_HOST",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "email.smtpPort",
    envVar: "SMTP_PORT",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
  },
  {
    key: "booking.jitsiBaseUrl",
    envVar: "JITSI_BASE_URL",
    home: "config-var",
    tier: "developer",
    labelKey: null,
    helpKey: null,
  },
  {
    // ISS-127: the staging escape hatch. Never a policy an operator toggles at
    // runtime — it exists so one environment can capture mail without claiming
    // it delivers, and the release gate refuses Mailpit in production unless it
    // is set (and then reports the exception loudly).
    key: "email.allowMailpitInProduction",
    envVar: "EMAIL_ALLOW_MAILPIT_IN_PRODUCTION",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    reason:
      "Read by modules/email/transport.ts, which the release gate calls with " +
      "NODE_ENV=production; flipping it changes whether a deploy is allowed at " +
      "all, which is a deployment decision rather than a business one.",
  },
  {
    // ISS-127: dev/CI and staging Mailpit endpoint. Not pushed to production;
    // it is meaningless once EMAIL_PROVIDER=resend.
    key: "email.mailpitUrl",
    envVar: "MAILPIT_URL",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    reason:
      "Consumed by modules/email/mailpit.ts and only meaningful outside " +
      "production, where the transport is Resend.",
  },
  {
    key: "email.replyToAddress",
    envVar: "EMAIL_REPLY_TO",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    reason:
      "Deployment-wide default Reply-To, read by modules/email/service.ts. The " +
      "per-message value (contact notifications) always wins, so this is a " +
      "fallback for transactional mail rather than an editable recipient.",
  },
  {
    key: "email.contactAcknowledgment",
    envVar: "CONTACT_ACKNOWLEDGMENT",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    reason:
      "Read by modules/contact/service.ts while storing a submission; it " +
      "decides whether the visitor gets a receipt email, not whether the " +
      "enquiry is kept.",
  },
  {
    key: "email.contactAddress",
    envVar: "CONTACT_EMAIL",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    reason:
      "Notification recipient for storefront enquiries. Not an admin setting " +
      "because the contact form must be able to notify someone before any " +
      "admin can sign in and configure a value.",
  },
  {
    key: "owner.setupEmail",
    envVar: "OWNER_SETUP_EMAIL",
    home: "config-var",
    tier: "operations",
    labelKey: null,
    helpKey: null,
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
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    // ISS-212 / G-S05: signs session tokens. This entry used to describe a
    // variable nothing read; `modules/auth/session-token.ts` is the reader.
    key: "auth.secret",
    envVar: "BETTER_AUTH_SECRET",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "setup.auditSalt",
    envVar: "SETUP_AUDIT_SALT",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "jobs.cronSecret",
    envVar: "CRON_SECRET",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "owner.setupToken",
    envVar: "OWNER_SETUP_TOKEN",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "payments.stripeSecret",
    envVar: "STRIPE_SECRET_KEY",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "payments.stripeWebhook",
    envVar: "STRIPE_WEBHOOK_SECRET",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "payments.conektaPrivate",
    envVar: "CONEKTA_PRIVATE_KEY",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "payments.conektaWebhook",
    envVar: "CONEKTA_WEBHOOK_SECRET",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "email.resendApiKey",
    envVar: "RESEND_API_KEY",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    // ISS-127 Phase B: signs stateless unsubscribe links. Required in
    // production; failing closed beats issuing links anyone can forge.
    key: "email.unsubscribeSecret",
    envVar: "UNSUBSCRIBE_SECRET",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    // ISS-181: signs guest order-confirmation links. Unavoidably secret, and it
    // falls back to BETTER_AUTH_SECRET when unset.
    key: "orders.proofSecret",
    envVar: "ORDER_PROOF_SECRET",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "storage.accessKeyId",
    envVar: "S3_ACCESS_KEY_ID",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "storage.secretAccessKey",
    envVar: "S3_SECRET_ACCESS_KEY",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
  {
    key: "llm.apiKey",
    envVar: "LLM_API_KEY",
    home: "secret",
    tier: "operations",
    labelKey: null,
    helpKey: null,
    sensitive: true,
  },
];

export const ALL_SETTINGS: readonly SettingDefinition[] = [
  ...ADMIN_SETTINGS,
  ...CONFIG_VARS,
  ...SECRETS,
];

export const ADMIN_SETTINGS_BY_KEY = new Map(ADMIN_SETTINGS.map((entry) => [entry.key, entry]));

/** Admin settings grouped for rendering, in a stable order. */
export function adminSettingsByTier(tier: SettingTier): readonly AdminSettingDefinition[] {
  return ADMIN_SETTINGS.filter((entry) => entry.tier === tier);
}

/** The env var names an admin setting can be defaulted from. */
export function adminSettingEnvVars(): string[] {
  return ADMIN_SETTINGS.map((entry) => entry.envVar).filter((value): value is string =>
    Boolean(value),
  );
}
