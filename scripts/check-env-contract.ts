import { isIP } from "node:net";
import { isPooledDatabaseUrl } from "../src/infrastructure/db/urls";
import { finishChecker, type AuditCheck } from "./release-audit/types";
import { resolveEmailTransport } from "../src/modules/email/transport";
import {
  isLocalProviderUrl,
  resolveProviderCredentialState,
} from "../src/modules/ai-deliverables/local-endpoint";
import { envValueSource } from "../src/modules/ai-deliverables/llm-config";

export type EnvMap = Record<string, string | undefined>;

const STRIPE_DEV_SECRETS = new Set([
  "whsec_default_dev_secret",
  "whsec_test_ci_secret",
  "whsec_test",
  "test",
]);

const CONEKTA_DEV_SECRETS = new Set(["key_default_dev_secret", "whsec_conekta_ci_secret", "test"]);

const S3_DEV_VALUES = new Set(["commerce", "commerce-dev"]);

function present(env: EnvMap, key: string): boolean {
  const value = env[key];
  return typeof value === "string" && value.trim().length > 0;
}

function value(env: EnvMap, key: string): string {
  return (env[key] ?? "").trim();
}

function isLocal(valueToCheck: string): boolean {
  return /(?:^|[/:@])(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?:[/:]|$)/i.test(valueToCheck);
}

function check(
  id: string,
  severity: AuditCheck["severity"],
  status: AuditCheck["status"],
  detail: string,
): AuditCheck {
  return { check: id, severity, status, detail };
}

/** Static minimum only; this does not verify live TLS or effective privileges. */
export function checkDatabaseSecurityContract(env: EnvMap): AuditCheck[] {
  const parse = (raw: string): URL | null => {
    try {
      const url = new URL(raw);
      if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.username)
        return null;
      const host = url.hostname.toLowerCase().replace(/\.$/, "");
      if (
        isLocal(raw) ||
        host === "localhost" ||
        host.endsWith(".localhost") ||
        isIP(host.replace(/^\[|\]$/g, ""))
      )
        return null;
      if (["host", "hostaddr", "user", "service", "ssl"].some((key) => url.searchParams.has(key)))
        return null;
      if (
        url.searchParams.getAll("sslmode").length !== 1 ||
        url.searchParams.get("sslmode") !== "verify-full"
      )
        return null;
      if (
        url.searchParams.getAll("sslrootcert").length !== 1 ||
        url.searchParams.get("sslrootcert") !== "system"
      )
        return null;
      return url;
    } catch {
      return null;
    }
  };
  const runtime = parse(value(env, "DATABASE_URL"));
  const direct = parse(value(env, "DATABASE_URL_UNPOOLED"));
  const tlsSafe = !!runtime && !!direct && env.NODE_TLS_REJECT_UNAUTHORIZED !== "0";
  let separate = false;
  try {
    separate =
      !!runtime &&
      !!direct &&
      decodeURIComponent(runtime.username) !== decodeURIComponent(direct.username);
  } catch {
    separate = false;
  }
  return [
    check(
      "database-verified-tls",
      "block",
      tlsSafe ? "pass" : "fail",
      tlsSafe
        ? "Both URLs require verify-full with system roots; live verification still required"
        : "Both database URLs must use hostname TLS with sslmode=verify-full and sslrootcert=system; insecure overrides are not allowed",
    ),
    check(
      "database-role-separation",
      "block",
      separate ? "pass" : "fail",
      separate
        ? "Configured database usernames differ; effective grants remain unverified"
        : "Distinct explicitly configured runtime and migration database usernames are required",
    ),
    check(
      "database-direct-endpoint",
      "block",
      direct && !isPooledDatabaseUrl(direct.toString()) ? "pass" : "fail",
      "A direct, non-pooled migration endpoint is required",
    ),
  ];
}

/**
 * Production env-contract severity matrix (ISS-118 REL-AC-01/02).
 * BLOCK failures exit 1; WARN checks are collected in the report and are non-fatal.
 */
export function checkEnvContract(env: EnvMap = process.env): AuditCheck[] {
  const checks: AuditCheck[] = [];

  // --- Database -----------------------------------------------------------
  const databaseUrl = value(env, "DATABASE_URL");
  const isPostgresUrl = /^postgres(ql)?:\/\//i.test(databaseUrl);

  if (!present(env, "DATABASE_URL")) {
    checks.push(check("database-url", "block", "fail", "DATABASE_URL is missing"));
  } else if (!isPostgresUrl) {
    checks.push(
      check("database-url", "block", "fail", "DATABASE_URL must use postgres:// or postgresql://"),
    );
  } else if (isLocal(databaseUrl)) {
    checks.push(
      check(
        "database-url",
        "block",
        "fail",
        "DATABASE_URL points at localhost/127.0.0.1 instead of the production database",
      ),
    );
  } else {
    checks.push(check("database-url", "block", "pass", "production database URL is set"));
  }

  if (isPostgresUrl && !isLocal(databaseUrl)) {
    if (isPooledDatabaseUrl(databaseUrl)) {
      checks.push(
        present(env, "DATABASE_URL_UNPOOLED")
          ? check(
              "database-url-pooled",
              "warn",
              "pass",
              "DATABASE_URL is pooled and DATABASE_URL_UNPOOLED is set",
            )
          : check(
              "database-url-pooled",
              "warn",
              "warn",
              "DATABASE_URL is pooled but DATABASE_URL_UNPOOLED is missing; migrations/admin scripts will use the pooler",
            ),
      );
    }
  }

  checks.push(...checkDatabaseSecurityContract(env));

  // --- Public application URL --------------------------------------------
  const appUrl = value(env, "NEXT_PUBLIC_APP_URL") || value(env, "APP_URL");
  if (!appUrl) {
    checks.push(
      check("public-app-url", "block", "fail", "NEXT_PUBLIC_APP_URL (or APP_URL) is missing"),
    );
  } else if (isLocal(appUrl)) {
    checks.push(
      check("public-app-url", "block", "fail", "NEXT_PUBLIC_APP_URL/APP_URL points at localhost"),
    );
  } else if (!appUrl.startsWith("https://")) {
    checks.push(
      check(
        "public-app-url",
        "block",
        "fail",
        "NEXT_PUBLIC_APP_URL/APP_URL must use https in production",
      ),
    );
  } else {
    checks.push(check("public-app-url", "block", "pass", "public URL is https"));
  }

  // --- Payment webhook secrets (only when the provider is enabled) -------
  if (!present(env, "STRIPE_SECRET_KEY")) {
    checks.push(
      check(
        "stripe-webhook-secret",
        "block",
        "skip",
        "Stripe is not enabled (STRIPE_SECRET_KEY unset)",
      ),
    );
  } else if (!present(env, "STRIPE_WEBHOOK_SECRET")) {
    checks.push(
      check(
        "stripe-webhook-secret",
        "block",
        "fail",
        "Stripe is enabled but STRIPE_WEBHOOK_SECRET is missing",
      ),
    );
  } else if (STRIPE_DEV_SECRETS.has(value(env, "STRIPE_WEBHOOK_SECRET"))) {
    checks.push(
      check(
        "stripe-webhook-secret",
        "block",
        "fail",
        "STRIPE_WEBHOOK_SECRET is a development/CI default",
      ),
    );
  } else {
    checks.push(check("stripe-webhook-secret", "block", "pass", "Stripe webhook secret is set"));
  }

  const conektaSecret = value(env, "CONEKTA_WEBHOOK_SECRET") || value(env, "CONEKTA_SECRET_KEY");
  if (!present(env, "CONEKTA_PRIVATE_KEY")) {
    checks.push(
      check(
        "conekta-webhook-secret",
        "block",
        "skip",
        "Conekta is not enabled (CONEKTA_PRIVATE_KEY unset)",
      ),
    );
  } else if (!conektaSecret) {
    checks.push(
      check(
        "conekta-webhook-secret",
        "block",
        "fail",
        "Conekta is enabled but CONEKTA_WEBHOOK_SECRET is missing",
      ),
    );
  } else if (CONEKTA_DEV_SECRETS.has(conektaSecret)) {
    checks.push(
      check(
        "conekta-webhook-secret",
        "block",
        "fail",
        "CONEKTA_WEBHOOK_SECRET is a development/CI default",
      ),
    );
  } else {
    checks.push(check("conekta-webhook-secret", "block", "pass", "Conekta webhook secret is set"));
  }

  // --- Background worker secret ------------------------------------------
  if (!present(env, "CRON_SECRET")) {
    checks.push(check("cron-secret", "block", "fail", "CRON_SECRET is missing"));
  } else if (value(env, "CRON_SECRET").length < 16) {
    checks.push(check("cron-secret", "warn", "warn", "CRON_SECRET is shorter than 16 characters"));
  } else {
    checks.push(check("cron-secret", "block", "pass", "CRON_SECRET is set"));
  }

  // --- Maintenance mode (ISS-123) ----------------------------------------
  const maintenance = value(env, "MAINTENANCE_MODE").toLowerCase();
  if (maintenance && maintenance !== "true" && maintenance !== "false") {
    checks.push(
      check("maintenance-mode", "warn", "warn", "MAINTENANCE_MODE must be `true` or `false`"),
    );
  } else {
    checks.push(
      check(
        "maintenance-mode",
        "warn",
        "pass",
        maintenance === "true"
          ? "MAINTENANCE_MODE is enabled (storefront 503 window)"
          : "MAINTENANCE_MODE is off (default)",
      ),
    );
  }

  // --- Object storage -----------------------------------------------------
  const accessKey = value(env, "S3_ACCESS_KEY_ID") || value(env, "S3_ACCESS_KEY");
  const secretKey = value(env, "S3_SECRET_ACCESS_KEY") || value(env, "S3_SECRET_KEY");
  if (!accessKey || !secretKey) {
    checks.push(
      check("s3-credentials", "block", "fail", "S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY are missing"),
    );
  } else if (S3_DEV_VALUES.has(accessKey) || S3_DEV_VALUES.has(secretKey)) {
    checks.push(
      check(
        "s3-credentials",
        "block",
        "fail",
        "S3 credentials use the local dev defaults (commerce/commerce-dev)",
      ),
    );
  } else {
    checks.push(check("s3-credentials", "block", "pass", "S3 credentials are set"));
  }

  if (present(env, "S3_ENDPOINT") && isLocal(value(env, "S3_ENDPOINT"))) {
    checks.push(
      check(
        "s3-endpoint",
        "warn",
        "warn",
        "S3_ENDPOINT points at localhost; production should use a managed endpoint",
      ),
    );
  }

  // --- Email transport (ISS-211 / G-S04) -----------------------------------
  // This used to require SMTP_HOST and then ignore it: no runtime code read the
  // variable, so the gate certified a host that could not affect delivery. The
  // rule now comes from the same pure function the runtime uses, so the gate
  // and the sender cannot disagree about what production does.
  const transport = resolveEmailTransport({ ...env, NODE_ENV: "production" });
  // The staging escape hatch is reported as a WARN, not a `pass`: the decision
  // is `blocked: false` (the deployment may run) but mail is captured, and a
  // gate that called that a clean pass would be certifying delivery that does
  // not happen. Only `block` failures exit non-zero, so this stays deployable.
  const transportIsException = transport.reason === "mailpit-override";
  checks.push(
    check(
      "email-transport",
      "block",
      transport.blocked ? "fail" : transportIsException ? "warn" : "pass",
      transport.blocked
        ? transport.detail
        : transportIsException
          ? `${transport.detail} — this deployment delivers no customer email; unset EMAIL_ALLOW_MAILPIT_IN_PRODUCTION before a public launch`
          : `production email transport: ${transport.reason}`,
    ),
  );
  // A staging Mailpit exception must not become a public release. The release
  // workflow sets PUBLIC_LAUNCH=true for a published (non-prerelease) release or
  // a manual production dispatch. Matching Vercel's configuration cannot make
  // captured mail a delivering transport, so this is a separate hard gate.
  const publicLaunch = value(env, "PUBLIC_LAUNCH").trim().toLowerCase() === "true";
  checks.push(
    check(
      "email-public-launch",
      "block",
      publicLaunch && transportIsException ? "fail" : "pass",
      publicLaunch && transportIsException
        ? "PUBLIC_LAUNCH=true requires a delivering transport; unset EMAIL_ALLOW_MAILPIT_IN_PRODUCTION"
        : publicLaunch
          ? "public launch requires a delivering transport"
          : "not a public launch",
    ),
  );
  // ISS-127: production email also needs a verified sender and a destination
  // for contact enquiries. These are blocks, not warnings: a production deploy
  // whose contact form has nowhere to send (or whose sender is unverified) is
  // exactly the silent failure this issue exists to remove. `EMAIL_FROM` is
  // checked here alongside the contact destination.
  checks.push(
    check(
      "email-from",
      "block",
      present(env, "EMAIL_FROM") ? "pass" : "fail",
      present(env, "EMAIL_FROM")
        ? "EMAIL_FROM is set (sender verification must be checked separately)"
        : "EMAIL_FROM is required in production",
    ),
  );
  if (!present(env, "CONTACT_EMAIL")) {
    checks.push(
      check(
        "contact-email",
        "block",
        "fail",
        "CONTACT_EMAIL is required in production: contact-form notifications and the acknowledgement's Reply-To have no destination without it",
      ),
    );
  } else {
    checks.push(check("contact-email", "block", "pass", "CONTACT_EMAIL is set"));
  }

  // The unsubscribe link is HMAC-signed. Without the secret, production cannot
  // issue a link that verifies, so the welcome email is skipped and a subscriber
  // would have no way out (ISS-127 AC-06). Fail the release instead.
  if (!present(env, "UNSUBSCRIBE_SECRET")) {
    checks.push(
      check(
        "unsubscribe-secret",
        "block",
        "fail",
        "UNSUBSCRIBE_SECRET is required in production: without it no signed unsubscribe link can be issued (ISS-127 AC-06)",
      ),
    );
  } else if (value(env, "UNSUBSCRIBE_SECRET").trim().length < 16) {
    checks.push(
      check(
        "unsubscribe-secret",
        "block",
        "fail",
        "UNSUBSCRIBE_SECRET is shorter than 16 characters; use a generated secret (openssl rand -base64 32)",
      ),
    );
  } else {
    checks.push(check("unsubscribe-secret", "block", "pass", "UNSUBSCRIBE_SECRET is set"));
  }

  // SMTP_HOST is still allowed to be set (an operator may keep it while
  // migrating), but a localhost value is now a warning rather than a fictional
  // blocker: with EMAIL_PROVIDER=resend it is genuinely inert.
  if (present(env, "SMTP_HOST") && isLocal(value(env, "SMTP_HOST"))) {
    checks.push(
      check(
        "smtp-host",
        "warn",
        "warn",
        "SMTP_HOST points at localhost; no transport reads it, so this only matters if you intend to switch to SMTP",
      ),
    );
  }

  // --- Optional integrations (warn only) ---------------------------------
  // ISS-229: "no key" is no longer automatically a misconfiguration, because a
  // local provider legitimately runs without one. The rule is decided by the same
  // helper the runtime uses; a regex here would be a fourth copy of it.
  //
  // Note the status: a keyless local provider is still a `warn`. This audit runs on
  // *production* values, and a credential-free provider in production is a fact an
  // operator should read, not a clean pass. A development run is unaffected.
  const llmBaseUrl = value(env, "LLM_BASE_URL");
  const llmIsLocal = llmBaseUrl.length > 0 && isLocalProviderUrl(llmBaseUrl);

  // ISS-229 follow-up: the credential must be resolved through the same alias list the
  // resolver uses. Checking only `LLM_API_KEY` reported `missing_provider_key` for a
  // configuration whose `OPENAI_API_KEY` the runtime accepts - an audit that contradicts
  // the code it audits is worse than no audit.
  const llmKey = envValueSource(env, ["LLM_API_KEY", "OPENAI_API_KEY"]);

  if (!llmKey.value && llmIsLocal) {
    checks.push(
      check(
        "llm-config",
        "warn",
        "warn",
        "LLM_BASE_URL points at a local provider; no API key is required",
      ),
    );
  } else if (!llmKey.value) {
    checks.push(
      check(
        "llm-config",
        "warn",
        "warn",
        "LLM_API_KEY (or OPENAI_API_KEY) is unset; AI deliverables are refused (missing_provider_key) rather than generated",
      ),
    );
  } else if (!present(env, "LLM_MODEL") || !present(env, "LLM_BASE_URL")) {
    checks.push(
      check(
        "llm-config",
        "warn",
        "warn",
        "LLM_API_KEY is set but LLM_MODEL/LLM_BASE_URL is missing (half-configured)",
      ),
    );
  } else {
    // The runtime refuses a remote cleartext endpoint that carries a key, so the audit
    // must not certify that same configuration as "fully configured" - an audit that
    // contradicts the code it audits is worse than no audit (the reason this check
    // already resolves the credential through the alias list). Ask the same function
    // the adapter asks, so the two answers cannot drift.
    const credential = resolveProviderCredentialState({
      baseUrl: llmBaseUrl,
      apiKey: llmKey.value,
    });
    if (credential.refusal === "cleartext_credential") {
      checks.push(
        check(
          "llm-config",
          "warn",
          "warn",
          "LLM_BASE_URL uses http:// with an API key set: the runtime refuses to send a credential in cleartext and falls back to template output. Use https:// for any remote endpoint.",
        ),
      );
    } else {
      checks.push(check("llm-config", "warn", "pass", "LLM provider is fully configured"));
    }
  }

  // ISS-229: a keyless provider promoted to production is a deliberate choice in a
  // self-hosted Docker deployment and a surprising one on a managed platform. Warn,
  // never block: this runner reads the *promoted* value, not the admin switch (which
  // lives in the database), so it cannot tell whether the module is even on sale.
  if (llmIsLocal) {
    checks.push(
      check(
        "llm-local-provider",
        "warn",
        "warn",
        "LLM_BASE_URL points at a local provider; generation can run without a credential, and any provider outage falls back to template output",
      ),
    );
  }

  // --- ISS-157 LLM cost controls (semantics revised by ISS-182) ----------
  // Since ADR-035 these variables are *defaults* for the admin configuration,
  // not the runtime source of truth. The check still earns its place: a value
  // seeded here is what an operator will see and accept in the setup wizard, so
  // a nonsensical default is a real problem even though an admin can override
  // it later. The messages say "default" to keep that distinction honest.
  const moduleEnabled = value(env, "MODULE_GENERATED_DELIVERABLES").toLowerCase() === "true";
  if (moduleEnabled) {
    if (!present(env, "LLM_DAILY_TOKEN_BUDGET")) {
      checks.push(
        check(
          "llm-budget",
          "warn",
          "warn",
          "MODULE_GENERATED_DELIVERABLES defaults to on but LLM_DAILY_TOKEN_BUDGET is unset; the seeded admin configuration would be uncapped per day",
        ),
      );
    } else {
      const parsed = Number.parseInt(value(env, "LLM_DAILY_TOKEN_BUDGET"), 10);
      checks.push(
        Number.isFinite(parsed) && parsed > 0
          ? check("llm-budget", "warn", "pass", "LLM daily token budget is set")
          : check(
              "llm-budget",
              "warn",
              "warn",
              "LLM_DAILY_TOKEN_BUDGET default must be a positive integer",
            ),
      );
    }

    const orderCap = value(env, "LLM_MAX_TOKENS_PER_ORDER");
    if (present(env, "LLM_MAX_TOKENS_PER_ORDER")) {
      const parsed = Number.parseInt(orderCap, 10);
      checks.push(
        Number.isFinite(parsed) && parsed > 0
          ? check("llm-order-cap", "warn", "pass", "LLM per-order token cap is set")
          : check(
              "llm-order-cap",
              "warn",
              "warn",
              "LLM_MAX_TOKENS_PER_ORDER default must be a positive integer",
            ),
      );
    } else {
      checks.push(
        check(
          "llm-order-cap",
          "warn",
          "warn",
          "LLM_MAX_TOKENS_PER_ORDER is unset; the 8000-token default applies",
        ),
      );
    }
  }

  if (!present(env, "SENTRY_DSN") && !present(env, "ANALYTICS_ID")) {
    checks.push(
      check("analytics", "warn", "warn", "No analytics/monitoring key is configured (optional)"),
    );
  } else {
    checks.push(check("analytics", "warn", "pass", "Analytics/monitoring is configured"));
  }

  return checks;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  finishChecker("Environment contract", checkEnvContract(process.env));
}
