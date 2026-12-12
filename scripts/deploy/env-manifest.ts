/**
 * ISS-129: the single mapping between `.env.production` keys and the two
 * production stores (Vercel runtime + GitHub `production` environment).
 *
 * Rules:
 *  - Runtime values live in Vercel; GitHub only receives the copies the release
 *    audit/migration needs (prefixed `PROD_`).
 *  - Deployment credentials are GitHub-only and never pushed to Vercel.
 *  - `never` entries document values that must not be pushed by this tool.
 *
 * This module must stay free of network/process side effects so the manifest can
 * be unit-tested and statically compared with `.env.production.example`.
 */

export type EnvTarget = "vercel" | "github" | "both" | "never";

export interface EnvEntry {
  /** Key in `.env.production`. */
  source: string;
  targets: EnvTarget;
  /** Vercel key; defaults to `source`. */
  vercelName?: string;
  /** GitHub names; defaults to `PROD_<source>` for `both`, `<source>` for `github`. */
  githubNames?: string[];
  /** Must be present and non-empty for every selected target. */
  required?: boolean;
  /** Only pushed when `--include-temp` is passed (for example owner bootstrap). */
  temporary?: boolean;
  /** GitHub secret (default) vs repository variable (`false`). */
  secret?: boolean;
  note?: string;
}

export const GITHUB_ENVIRONMENT = "production";

/** Repository variables (not environment secrets) consumed by the workflows. */
export const GITHUB_VARIABLE_NAMES = new Set(["RELEASE_GATE_ENABLED", "LEGAL_ROUTES_ENABLED"]);

export const ENV_MANIFEST: readonly EnvEntry[] = [
  // --- Runtime + audit copies --------------------------------------------
  {
    source: "DATABASE_URL",
    targets: "both",
    githubNames: ["PROD_DATABASE_URL"],
    required: true,
    secret: true,
    note: "Neon pooled runtime URL; GitHub audit copy is PROD_DATABASE_URL; never used for migrations",
  },
  {
    source: "DATABASE_URL_UNPOOLED",
    targets: "github",
    githubNames: ["PROD_DATABASE_URL_UNPOOLED"],
    required: true,
    secret: true,
    note: "Neon direct migration/backup URL; GitHub receives PROD_DATABASE_URL_UNPOOLED.",
  },
  { source: "APP_URL", targets: "both", required: true },
  { source: "NEXT_PUBLIC_APP_URL", targets: "both", required: true },
  { source: "CRON_SECRET", targets: "both", required: true, secret: true },
  { source: "S3_ENDPOINT", targets: "both", required: true },
  { source: "S3_ACCESS_KEY_ID", targets: "both", required: true, secret: true },
  { source: "S3_SECRET_ACCESS_KEY", targets: "both", required: true, secret: true },
  { source: "S3_BUCKET_NAME", targets: "both", required: true },
  // ISS-211 / G-S04: NOT required. No transport reads these (mail is HTTP), so
  // requiring them made the promotion script demand a value that could not
  // affect delivery. They stay promotable for the day an SMTP transport exists.
  { source: "SMTP_HOST", targets: "both" },
  { source: "SMTP_PORT", targets: "both" },
  {
    source: "STRIPE_SECRET_KEY",
    targets: "both",
    secret: true,
    note: "Empty disables Stripe; the audit then skips the webhook check",
  },
  { source: "STRIPE_WEBHOOK_SECRET", targets: "both", secret: true },
  {
    source: "CONEKTA_PRIVATE_KEY",
    targets: "both",
    secret: true,
    note: "Empty disables Conekta; the audit then skips the webhook check",
  },
  { source: "CONEKTA_WEBHOOK_SECRET", targets: "both", secret: true },
  { source: "LLM_API_KEY", targets: "both", secret: true },
  { source: "LLM_MODEL", targets: "both" },
  { source: "LLM_BASE_URL", targets: "both" },
  { source: "SENTRY_DSN", targets: "both", secret: true },
  { source: "ANALYTICS_ID", targets: "both" },

  // --- Vercel-only runtime ------------------------------------------------
  { source: "S3_REGION", targets: "vercel" },
  {
    source: "ORDER_PROOF_TTL_SECONDS",
    targets: "vercel",
    note: "Guest order-link lifetime. Classified as a config var by the ISS-182 audit.",
  },
  {
    source: "JITSI_BASE_URL",
    targets: "vercel",
    note: "Read by src/modules/booking/jitsi.ts; was absent from every template until ISS-182.",
  },
  { source: "S3_FORCE_PATH_STYLE", targets: "vercel" },
  { source: "STRIPE_PUBLISHABLE_KEY", targets: "vercel" },
  { source: "EMAIL_FROM", targets: "both", required: true },
  {
    source: "EMAIL_REPLY_TO",
    targets: "both",
    note: "ISS-127: default Reply-To for transactional mail; a per-message replyTo (contact notifications) always wins",
  },
  {
    source: "RESEND_API_KEY",
    targets: "both",
    secret: true,
    required: true,
    note: "ISS-127: required in production. Without it `resolveEmailTransport` reports resend-without-key and the release gate blocks — there is no Mailpit fallback in production",
  },
  {
    source: "CONTACT_EMAIL",
    targets: "both",
    required: true,
    note: "ISS-127: destination for contact-form notifications and the acknowledgement's Reply-To",
  },
  {
    source: "UNSUBSCRIBE_SECRET",
    targets: "both",
    required: true,
    secret: true,
    note: "ISS-127 AC-06: signs stateless unsubscribe links. Rotating it expires every link already sent",
  },
  {
    source: "EMAIL_ALLOW_MAILPIT_IN_PRODUCTION",
    targets: "both",
    note: "ISS-127: staging-only escape hatch; only the literal `true` permits captured mail in production, and the release gate reports it as an exception",
  },
  { source: "MAINTENANCE_MODE", targets: "vercel" },
  { source: "MODULE_GENERATED_DELIVERABLES", targets: "vercel" },
  {
    source: "THEME_PACKS",
    targets: "vercel",
    note: "Comma-separated bundled theme pack names read at request time; naming a pack also makes its preset the default.",
  },
  { source: "LLM_PROVIDER", targets: "vercel" },
  { source: "LLM_TIMEOUT_MS", targets: "vercel" },
  { source: "LLM_TEMPERATURE", targets: "vercel" },
  { source: "LLM_RESPONSE_FORMAT", targets: "vercel" },
  { source: "LLM_AUTH_SCHEME", targets: "vercel" },
  { source: "LLM_EXTRA_HEADERS_JSON", targets: "vercel", secret: true },
  // ISS-157 cost controls. Pushed to Vercel (runtime) and GitHub (so the
  // release audit can validate the production values).
  { source: "LLM_DAILY_TOKEN_BUDGET", targets: "both" },
  { source: "LLM_MAX_TOKENS_PER_ORDER", targets: "both" },
  { source: "LLM_MAX_COMPLETION_TOKENS", targets: "both" },
  { source: "LLM_COST_ALERT_PCT", targets: "both" },
  {
    source: "LLM_ALERT_EMAIL",
    targets: "vercel",
    note: "Recorded only: no email is sent. The daily cost alert is an admin_audit_log row plus a server log line; this key is seeded for the day outbound alerting exists (ISS-229 follow-up).",
  },
  { source: "CORS_ALLOWED_ORIGINS", targets: "vercel" },
  { source: "COOKIE_DOMAIN", targets: "vercel" },
  { source: "HEADLESS_STOREFRONT_ONLY", targets: "vercel" },
  { source: "SPEC_PUBLIC_ENABLED", targets: "vercel" },

  // --- Temporary bootstrap (Vercel only, never GitHub) --------------------
  {
    source: "OWNER_SETUP_TOKEN",
    targets: "vercel",
    temporary: true,
    secret: true,
    note: "Remove after the first owner claims; the route then returns 404",
  },
  { source: "OWNER_SETUP_EMAIL", targets: "vercel", temporary: true },

  // --- GitHub-only deployment credentials ---------------------------------
  { source: "VERCEL_TOKEN", targets: "github", required: true, secret: true },
  { source: "VERCEL_ORG_ID", targets: "github", required: true, secret: true },
  { source: "VERCEL_PROJECT_ID", targets: "github", required: true, secret: true },
  { source: "NEON_API_KEY", targets: "github", required: true, secret: true },
  { source: "NEON_PROJECT_ID", targets: "github", required: true, secret: true },
  {
    source: "BACKUP_PASSPHRASE",
    targets: "github",
    required: true,
    secret: true,
    note: "Encrypts the pg_dump fallback when the Neon branch backup is unavailable",
  },

  // --- GitHub repository variables ---------------------------------------
  {
    source: "RELEASE_GATE_ENABLED",
    targets: "github",
    githubNames: ["RELEASE_GATE_ENABLED"],
    secret: false,
    note: "Repository variable, not an environment secret; leave false until setup is complete",
  },
  {
    source: "LEGAL_ROUTES_ENABLED",
    targets: "github",
    githubNames: ["LEGAL_ROUTES_ENABLED"],
    secret: false,
    note: "Repository variable; true makes post-deploy smoke exercise /privacy and /terms",
  },

  // --- Explicitly never pushed by this tool ------------------------------
  {
    source: "MAILPIT_URL",
    targets: "never",
    note: "Development/CI only; production email uses Resend or the configured SMTP host",
  },
  {
    source: "BETTER_AUTH_SECRET",
    targets: "never",
    note: "Provision manually in Vercel; the promotion script never handles auth secrets",
  },
  {
    source: "BETTER_AUTH_URL",
    targets: "never",
    note: "Provision manually in Vercel; use the canonical https origin",
  },
  {
    source: "ALLOW_DEMO_SEED",
    targets: "never",
    note: "Must never be true in production",
  },
  // Moved out of "never" by ISS-211: the selection is now read by
  // `modules/email/transport.ts` and the release gate, so production must be
  // able to state it rather than infer it from whether a key happens to exist.
  { source: "EMAIL_PROVIDER", targets: "both", required: true },
];

export function vercelName(entry: EnvEntry): string {
  return entry.vercelName ?? entry.source;
}

export function githubNames(entry: EnvEntry): string[] {
  if (entry.githubNames?.length) return entry.githubNames;
  return entry.targets === "both" ? [`PROD_${entry.source}`] : [entry.source];
}

export function isGithubVariable(entry: EnvEntry): boolean {
  return entry.secret === false;
}

/** Validation errors only; never include a value. */
export function validateManifest(entries: readonly EnvEntry[] = ENV_MANIFEST): string[] {
  const errors: string[] = [];
  const sources = new Set<string>();
  const vercelNames = new Set<string>();
  const githubSecretNames = new Set<string>();
  const githubVariableNames = new Set<string>();

  for (const entry of entries) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(entry.source)) {
      errors.push(`invalid source key: ${entry.source}`);
    }
    if (sources.has(entry.source)) errors.push(`duplicate source key: ${entry.source}`);
    sources.add(entry.source);

    if (!["vercel", "github", "both", "never"].includes(entry.targets)) {
      errors.push(`invalid target for ${entry.source}`);
    }
    if (entry.temporary && entry.targets !== "vercel" && entry.targets !== "both") {
      errors.push(`temporary key ${entry.source} must be Vercel-only`);
    }
    if (entry.targets === "never") {
      if (entry.vercelName || entry.githubNames?.length) {
        errors.push(`never-pushed key ${entry.source} must not declare remote names`);
      }
      continue;
    }
    if (entry.targets === "vercel" || entry.targets === "both") {
      const name = vercelName(entry);
      if (vercelNames.has(name)) errors.push(`duplicate Vercel name: ${name}`);
      vercelNames.add(name);
    }
    if (entry.targets === "github" || entry.targets === "both") {
      for (const name of githubNames(entry)) {
        const names = isGithubVariable(entry) ? githubVariableNames : githubSecretNames;
        if (names.has(name)) errors.push(`duplicate GitHub name: ${name}`);
        names.add(name);
      }
      if (isGithubVariable(entry) && entry.targets !== "github") {
        errors.push(`GitHub variable ${entry.source} must be GitHub-only`);
      }
      if (isGithubVariable(entry) && !GITHUB_VARIABLE_NAMES.has(entry.source)) {
        errors.push(`unknown GitHub variable: ${entry.source}`);
      }
      if (!isGithubVariable(entry) && GITHUB_VARIABLE_NAMES.has(entry.source)) {
        errors.push(`${entry.source} must be a GitHub variable, not a secret`);
      }
    }
    if (entry.secret === false && entry.targets === "vercel") {
      errors.push(`${entry.source} sets secret:false but is Vercel-only`);
    }
  }
  return errors;
}

export function entriesFor(
  target: "vercel" | "github",
  entries: readonly EnvEntry[] = ENV_MANIFEST,
): EnvEntry[] {
  return entries.filter((entry) => entry.targets === target || entry.targets === "both");
}
