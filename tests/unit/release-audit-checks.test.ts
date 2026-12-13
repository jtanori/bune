import { describe, expect, it } from "vitest";
import { checkEnvContract } from "../../scripts/check-env-contract";
import {
  scanCommittedCredentials,
  scanLocalhostConfig,
  scanLogHygiene,
  scanOpenAiBoundary,
} from "../../scripts/check-security-smoke";
import {
  checkAppliedMigrations,
  checkJournalConsistency,
  scanDestructiveOps,
} from "../../scripts/check-migration-safety";
import { checkVerificationDebt } from "../../scripts/check-verification-debt";
import { isBlockingFailure, renderReportSection } from "../../scripts/release-audit/types";

const validEnv: Record<string, string | undefined> = {
  DATABASE_URL:
    "postgres://app:pass@db-pooler.prod.example.com:5432/commerce?sslmode=verify-full&sslrootcert=system",
  DATABASE_URL_UNPOOLED:
    "postgres://migrator:pass@db.prod.example.com:5432/commerce?sslmode=verify-full&sslrootcert=system",
  NEXT_PUBLIC_APP_URL: "https://shop.example.com",
  STRIPE_SECRET_KEY: "sk_live_example",
  STRIPE_WEBHOOK_SECRET: "whsec_live_example",
  CONEKTA_PRIVATE_KEY: "key_live_example",
  CONEKTA_WEBHOOK_SECRET: "conekta_live_example",
  CRON_SECRET: "a-very-long-random-cron-secret",
  S3_ACCESS_KEY_ID: "AKIAPRODUCTION",
  S3_SECRET_ACCESS_KEY: "production-secret",
  S3_ENDPOINT: "https://s3.amazonaws.com",
  // ISS-211 / G-S04: production email must name a transport that actually
  // delivers. `SMTP_HOST` used to be required here and read by nothing.
  EMAIL_PROVIDER: "resend",
  RESEND_API_KEY: "re_production_key",
  // ISS-127: production email needs a verified sender, a destination for
  // contact enquiries, and a secret to sign unsubscribe links.
  EMAIL_FROM: "Store <no-reply@shop.example.com>",
  CONTACT_EMAIL: "support@shop.example.com",
  UNSUBSCRIBE_SECRET: "unsubscribe-secret-production-value",
  LLM_API_KEY: "llm-key",
  LLM_MODEL: "gpt-4o",
  LLM_BASE_URL: "https://api.openai.com/v1",
  SENTRY_DSN: "https://sentry.example.com/1",
};

function blocking(checks: ReturnType<typeof checkEnvContract>, id: string) {
  return checks.find((entry) => entry.check === id && entry.severity === "block");
}

describe("Unit: ISS-127 production email contract", () => {
  it("blocks a missing or blank EMAIL_FROM", () => {
    expect(
      blocking(checkEnvContract({ ...validEnv, EMAIL_FROM: "  " }), "email-from")?.status,
    ).toBe("fail");
    expect(blocking(checkEnvContract(validEnv), "email-from")?.status).toBe("pass");
  });

  it("blocks a missing CONTACT_EMAIL and a missing/short UNSUBSCRIBE_SECRET", () => {
    expect(
      blocking(checkEnvContract({ ...validEnv, CONTACT_EMAIL: "" }), "contact-email")?.status,
    ).toBe("fail");
    expect(
      blocking(checkEnvContract({ ...validEnv, UNSUBSCRIBE_SECRET: "" }), "unsubscribe-secret")
        ?.status,
    ).toBe("fail");
    // A short secret is still a block: it is a signing key, and a guessable one
    // would let anyone forge an unsubscribe link for any address.
    expect(
      blocking(checkEnvContract({ ...validEnv, UNSUBSCRIBE_SECRET: "short" }), "unsubscribe-secret")
        ?.status,
    ).toBe("fail");
  });

  it("reports the mailpit escape hatch as a warning, not a clean pass", () => {
    const checks = checkEnvContract({
      ...validEnv,
      EMAIL_PROVIDER: "mailpit",
      EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "true",
    });
    const transport = checks.find((entry) => entry.check === "email-transport")!;
    expect(transport.status).toBe("warn");
    // Deployable (a staging box needs to boot) but never silent: the detail
    // says no customer email is delivered.
    expect(transport.detail).toContain("delivers no customer email");
    expect(isBlockingFailure(checks)).toBe(false);
  });

  it("blocks the mailpit override on a public launch", () => {
    const checks = checkEnvContract({
      ...validEnv,
      EMAIL_PROVIDER: "mailpit",
      EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "true",
      PUBLIC_LAUNCH: "true",
    });
    expect(checks.find((entry) => entry.check === "email-public-launch")?.status).toBe("fail");
    expect(isBlockingFailure(checks)).toBe(true);
  });

  it("keeps the staging mailpit exception nonblocking outside a public launch", () => {
    const checks = checkEnvContract({
      ...validEnv,
      EMAIL_PROVIDER: "mailpit",
      EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "true",
      PUBLIC_LAUNCH: "false",
    });
    expect(checks.find((entry) => entry.check === "email-public-launch")?.status).toBe("pass");
    expect(isBlockingFailure(checks)).toBe(false);
  });

  it("still blocks mailpit in production without the override", () => {
    const transport = checkEnvContract({
      ...validEnv,
      EMAIL_PROVIDER: "mailpit",
      EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "",
    }).find((entry) => entry.check === "email-transport")!;
    expect(transport.status).toBe("fail");
  });
});

describe("Unit: release audit env-contract severity matrix (REL-AC-01/02)", () => {
  it("passes a complete production env and reports no blocking failures", () => {
    const checks = checkEnvContract(validEnv);
    expect(isBlockingFailure(checks)).toBe(false);
    expect(checks.find((entry) => entry.check === "llm-config")?.status).toBe("pass");
    expect(checks.find((entry) => entry.check === "analytics")?.status).toBe("pass");
  });

  it("blocks a missing or localhost database URL", () => {
    expect(
      blocking(checkEnvContract({ ...validEnv, DATABASE_URL: "" }), "database-url")?.status,
    ).toBe("fail");
    expect(
      blocking(
        checkEnvContract({
          ...validEnv,
          DATABASE_URL: "postgres://commerce:commerce@localhost:5434/commerce_bune",
        }),
        "database-url",
      )?.status,
    ).toBe("fail");
  });

  it("blocks http/localhost public URLs", () => {
    expect(
      blocking(
        checkEnvContract({ ...validEnv, NEXT_PUBLIC_APP_URL: "http://localhost:3000" }),
        "public-app-url",
      )?.status,
    ).toBe("fail");
    expect(
      blocking(
        checkEnvContract({ ...validEnv, NEXT_PUBLIC_APP_URL: "http://shop.example.com" }),
        "public-app-url",
      )?.status,
    ).toBe("fail");
  });

  it("blocks dev-default/CI webhook secrets when the provider is enabled", () => {
    expect(
      blocking(
        checkEnvContract({ ...validEnv, STRIPE_WEBHOOK_SECRET: undefined }),
        "stripe-webhook-secret",
      )?.status,
    ).toBe("fail");
    expect(
      blocking(
        checkEnvContract({
          ...validEnv,
          STRIPE_WEBHOOK_SECRET: "whsec_default_dev_secret",
        }),
        "stripe-webhook-secret",
      )?.status,
    ).toBe("fail");
    expect(
      blocking(
        checkEnvContract({
          ...validEnv,
          CONEKTA_WEBHOOK_SECRET: "key_default_dev_secret",
        }),
        "conekta-webhook-secret",
      )?.status,
    ).toBe("fail");
  });

  it("blocks dev-default S3 credentials and a missing cron secret", () => {
    expect(
      blocking(checkEnvContract({ ...validEnv, S3_ACCESS_KEY_ID: "commerce" }), "s3-credentials")
        ?.status,
    ).toBe("fail");
    expect(
      blocking(checkEnvContract({ ...validEnv, CRON_SECRET: "" }), "cron-secret")?.status,
    ).toBe("fail");
  });

  /**
   * G-S04. The old gate blocked a localhost `SMTP_HOST` — a variable no
   * transport read — and passed a deploy whose mail could not be delivered.
   * These assert the inverted, honest rule.
   */
  it("blocks production email selections that cannot deliver (G-S04)", () => {
    const cases: Array<[Record<string, string | undefined>, string]> = [
      [{ EMAIL_PROVIDER: "mailpit" }, "captures mail locally"],
      [{ EMAIL_PROVIDER: "smtp" }, "no SMTP transport is implemented"],
      [{ EMAIL_PROVIDER: "resend", RESEND_API_KEY: undefined }, "requires RESEND_API_KEY"],
      [{ EMAIL_PROVIDER: undefined, RESEND_API_KEY: undefined }, "no way to deliver email"],
    ];
    for (const [overrides, expected] of cases) {
      const entry = blocking(checkEnvContract({ ...validEnv, ...overrides }), "email-transport");
      expect(entry?.status).toBe("fail");
      expect(entry?.detail ?? expected).toContain(expected);
    }
  });

  it("passes when production names Resend with a key, even with a stale SMTP_HOST", () => {
    const checks = checkEnvContract({ ...validEnv, SMTP_HOST: "localhost" });
    expect(blocking(checks, "email-transport")?.status).toBe("pass");
    // The variable is still surfaced, but as a warning: with EMAIL_PROVIDER=resend
    // it is genuinely inert, and pretending otherwise was the original defect.
    expect(checks.find((entry) => entry.check === "smtp-host")?.status).toBe("warn");
  });

  it("warns when the deliverables module is enabled without a daily LLM budget (ISS-157)", () => {
    const enabled = checkEnvContract({
      ...validEnv,
      MODULE_GENERATED_DELIVERABLES: "true",
    });
    expect(isBlockingFailure(enabled)).toBe(false);
    expect(enabled.find((entry) => entry.check === "llm-budget")?.status).toBe("warn");

    const budgeted = checkEnvContract({
      ...validEnv,
      MODULE_GENERATED_DELIVERABLES: "true",
      LLM_DAILY_TOKEN_BUDGET: "250000",
      LLM_MAX_TOKENS_PER_ORDER: "8000",
    });
    expect(budgeted.find((entry) => entry.check === "llm-budget")?.status).toBe("pass");
    expect(budgeted.find((entry) => entry.check === "llm-order-cap")?.status).toBe("pass");

    const invalid = checkEnvContract({
      ...validEnv,
      MODULE_GENERATED_DELIVERABLES: "true",
      LLM_DAILY_TOKEN_BUDGET: "not-a-number",
    });
    expect(invalid.find((entry) => entry.check === "llm-budget")?.status).toBe("warn");

    // With the module off the checks are not emitted at all.
    const disabled = checkEnvContract({ ...validEnv, MODULE_GENERATED_DELIVERABLES: "false" });
    expect(disabled.find((entry) => entry.check === "llm-budget")).toBeUndefined();
  });

  /**
   * ISS-229: the audit used to say an unset key "falls back to deterministic
   * output", which is false — the module is refused. A keyless local provider is a
   * supported shape, but it is a `warn` in a *production* audit, not a clean pass,
   * and it is listed separately so the release report names it.
   */
  it("distinguishes a local provider from a missing key", () => {
    const local = checkEnvContract({
      ...validEnv,
      LLM_API_KEY: undefined,
      LLM_BASE_URL: "http://host.docker.internal:11434/v1",
    });
    const localCheck = local.find((entry) => entry.check === "llm-config")!;
    expect(localCheck.status).toBe("warn");
    expect(localCheck.detail).toContain("local provider");

    const warning = local.find((entry) => entry.check === "llm-local-provider")!;
    expect(warning.severity).toBe("warn");
    expect(warning.status).toBe("warn");
    expect(isBlockingFailure(local)).toBe(false);

    const remote = checkEnvContract({ ...validEnv, LLM_API_KEY: undefined });
    const remoteCheck = remote.find((entry) => entry.check === "llm-config")!;
    expect(remoteCheck.status).toBe("warn");
    expect(remoteCheck.detail).toContain("missing_provider_key");
    expect(remote.find((entry) => entry.check === "llm-local-provider")).toBeUndefined();
  });

  it("does not certify a cleartext remote endpoint that carries a key", () => {
    // The runtime refuses this configuration before `fetch`, so the audit reporting
    // "fully configured" would contradict the code it audits.
    const refused = checkEnvContract({
      ...validEnv,
      LLM_API_KEY: "sk-live",
      LLM_MODEL: "gpt-4o-mini",
      LLM_BASE_URL: "http://llm.example.com/v1",
    });
    const refusedCheck = refused.find((entry) => entry.check === "llm-config")!;
    expect(refusedCheck.status).toBe("warn");
    expect(refusedCheck.detail).toContain("cleartext");
    // A warning, not a blocker: the storefront still runs on template output.
    expect(isBlockingFailure(refused)).toBe(false);

    // The same endpoint over https is genuinely fine, and must not warn.
    const secure = checkEnvContract({
      ...validEnv,
      LLM_API_KEY: "sk-live",
      LLM_MODEL: "gpt-4o-mini",
      LLM_BASE_URL: "https://llm.example.com/v1",
    });
    expect(secure.find((entry) => entry.check === "llm-config")!.status).toBe("pass");

    // Keyless local http keeps its existing wording and is not called cleartext.
    const local = checkEnvContract({
      ...validEnv,
      LLM_API_KEY: undefined,
      LLM_BASE_URL: "http://localhost:11434/v1",
    });
    expect(local.find((entry) => entry.check === "llm-config")!.detail).toContain("local provider");
  });

  it("does not call a public host with 'localhost' in it a local provider", () => {
    for (const baseUrl of [
      "https://localhost.evil.example.com/v1",
      "http://localhost@evil.example.com/v1",
    ]) {
      const checks = checkEnvContract({
        ...validEnv,
        LLM_API_KEY: undefined,
        LLM_BASE_URL: baseUrl,
      });
      const llmCheck = checks.find((entry) => entry.check === "llm-config")!;
      expect(llmCheck.status).toBe("warn");
      expect(llmCheck.detail).not.toContain("local provider");
      expect(checks.find((entry) => entry.check === "llm-local-provider")).toBeUndefined();
    }
  });

  /**
   * CodeRabbit #239: the check read `LLM_API_KEY` alone and reported
   * `missing_provider_key` for a configuration the resolver accepts through its
   * documented legacy alias. An audit that contradicts the code it audits is worse
   * than no audit.
   */
  it("honours the legacy OPENAI_API_KEY alias instead of reporting a missing key", () => {
    const checks = checkEnvContract({
      ...validEnv,
      LLM_API_KEY: undefined,
      OPENAI_API_KEY: "sk-legacy-alias",
    });
    const llmCheck = checks.find((entry) => entry.check === "llm-config")!;
    expect(llmCheck.status).toBe("pass");
    expect(llmCheck.detail).not.toContain("missing_provider_key");
  });

  it("describes keyless local generation as possible, not as unconditional", () => {
    // The warning fires for keyed and keyless local providers alike, so it must not
    // assert that generation runs without a credential when one was supplied.
    const checks = checkEnvContract({
      ...validEnv,
      LLM_API_KEY: "proxy-requires-a-key",
      LLM_BASE_URL: "http://127.0.0.1:11434/v1",
    });
    const warning = checks.find((entry) => entry.check === "llm-local-provider")!;
    expect(warning.detail).toContain("can run without a credential");
    expect(warning.detail).not.toContain("runs without a credential");
  });

  it("warns without blocking when only optional integrations are absent", () => {
    const checks = checkEnvContract({
      ...validEnv,
      LLM_API_KEY: undefined,
      LLM_MODEL: undefined,
      LLM_BASE_URL: undefined,
      SENTRY_DSN: undefined,
      ANALYTICS_ID: undefined,
    });
    expect(isBlockingFailure(checks)).toBe(false);
    expect(checks.find((entry) => entry.check === "llm-config")?.status).toBe("warn");
    expect(checks.find((entry) => entry.check === "analytics")?.status).toBe("warn");
  });
});

describe("Unit: release audit Neon URL diagnostics (DBM-AC-11)", () => {
  const pooled = "postgres://app:pass@db-pooler.example.com:6432/commerce";
  const direct = "postgres://app:pass@db.example.com:5432/commerce";

  it("blocks a runtime URL that is not postgres:// or postgresql://", () => {
    const checks = checkEnvContract({ ...validEnv, DATABASE_URL: "mysql://db.example.com/app" });
    expect(blocking(checks, "database-url")?.status).toBe("fail");
    expect(blocking(checks, "database-url")?.detail).toContain("postgres://");
  });

  it("warns when the runtime URL is pooled and the direct URL is missing", () => {
    const checks = checkEnvContract({
      ...validEnv,
      DATABASE_URL: pooled,
      DATABASE_URL_UNPOOLED: undefined,
    });
    expect(checks.find((entry) => entry.check === "database-url-pooled")?.status).toBe("warn");
  });

  it("passes when the runtime URL is pooled and the direct URL is set", () => {
    const checks = checkEnvContract({
      ...validEnv,
      DATABASE_URL: pooled,
      DATABASE_URL_UNPOOLED: direct,
    });
    expect(checks.find((entry) => entry.check === "database-url-pooled")?.status).toBe("pass");
  });

  it("blocks unverified TLS, identical roles and ambiguous URL options", () => {
    const runtime = validEnv.DATABASE_URL!;
    const direct = validEnv.DATABASE_URL_UNPOOLED!;
    expect(blocking(checkEnvContract(validEnv), "database-verified-tls")?.status).toBe("pass");
    expect(blocking(checkEnvContract(validEnv), "database-role-separation")?.status).toBe("pass");
    for (const unsafe of [
      runtime.replace("verify-full", "require"),
      runtime.replace("&sslrootcert=system", ""),
      `${runtime}&sslmode=disable`,
      `${runtime}&host=evil.test`,
      `${runtime}&ssl=false`,
      "postgres://app:synthetic-credential-unique@127.0.0.1/db?sslmode=verify-full&sslrootcert=system",
    ]) {
      const checks = checkEnvContract({ ...validEnv, DATABASE_URL: unsafe });
      expect(blocking(checks, "database-verified-tls")?.status).toBe("fail");
      expect(JSON.stringify(checks)).not.toContain("synthetic-credential-unique");
    }
    expect(
      blocking(
        checkEnvContract({ ...validEnv, DATABASE_URL_UNPOOLED: direct.replace("migrator", "app") }),
        "database-role-separation",
      )?.status,
    ).toBe("fail");
    expect(
      blocking(
        checkEnvContract({ ...validEnv, DATABASE_URL_UNPOOLED: undefined }),
        "database-role-separation",
      )?.status,
    ).toBe("fail");
    expect(
      blocking(
        checkEnvContract({ ...validEnv, NODE_TLS_REJECT_UNAUTHORIZED: "0" }),
        "database-verified-tls",
      )?.status,
    ).toBe("fail");
  });
});

describe("Unit: release audit security smoke (REL-AC-03)", () => {
  it("fails a seeded secret console.log fixture and passes a clean file", () => {
    const bad = scanLogHygiene([
      { path: "src/bad.ts", content: "console.log(process.env.STRIPE_SECRET_KEY)" },
    ]);
    expect(bad.status).toBe("fail");

    const clean = scanLogHygiene([{ path: "src/ok.ts", content: 'console.log("ok")' }]);
    expect(clean.status).toBe("pass");
  });

  it("enforces the OPENAI_* boundary outside llm-config.ts", () => {
    const bad = scanOpenAiBoundary([
      { path: "src/modules/foo.ts", content: "const key = process.env.OPENAI_API_KEY" },
    ]);
    expect(bad.status).toBe("fail");

    const allowed = scanOpenAiBoundary([
      {
        path: "src/modules/ai-deliverables/llm-config.ts",
        content: "const key = process.env.OPENAI_API_KEY",
      },
    ]);
    expect(allowed.status).toBe("pass");
  });

  it("rejects tracked credential files but allows .env.example", () => {
    expect(scanCommittedCredentials([".env.example", "src/app/page.tsx"]).status).toBe("pass");
    expect(scanCommittedCredentials([".env.local"]).status).toBe("fail");
    expect(scanCommittedCredentials(["certs/server.pem"]).status).toBe("fail");
  });

  it("rejects hardcoded localhost URLs in production config", () => {
    expect(
      scanLocalhostConfig([
        { path: "src/config/store.config.ts", content: 'const url = "http://localhost:9000"' },
      ]).status,
    ).toBe("fail");
    expect(
      scanLocalhostConfig([
        { path: "src/config/store.config.ts", content: "// http://localhost:9000\nconst ok = 1;" },
      ]).status,
    ).toBe("pass");
  });

  it("ignores trailing and block comments but still flags real config URLs (F13)", () => {
    expect(
      scanLocalhostConfig([
        {
          path: "src/config/store.config.ts",
          content: "const ok = 1; // http://localhost:9000 is dev-only",
        },
      ]).status,
    ).toBe("pass");
    expect(
      scanLocalhostConfig([
        {
          path: "src/config/store.config.ts",
          content: "/* http://localhost:9000 */\nconst ok = 2;",
        },
      ]).status,
    ).toBe("pass");
    // A URL inside a string literal survives comment stripping.
    expect(
      scanLocalhostConfig([
        {
          path: "src/config/store.config.ts",
          content: 'const url = "http://localhost:9000"; // see above',
        },
      ]).status,
    ).toBe("fail");
  });

  it("catches secret-ish values across multi-line console calls and DATABASE_URL (F13)", () => {
    const multiLine = scanLogHygiene([
      {
        path: "src/bad.ts",
        content: 'console.log(\n  "db:",\n  process.env.DATABASE_URL,\n);',
      },
    ]);
    expect(multiLine.status).toBe("fail");

    const directUrl = scanLogHygiene([
      { path: "src/bad.ts", content: "console.log(process.env.DATABASE_URL)" },
    ]);
    expect(directUrl.status).toBe("fail");

    const dsn = scanLogHygiene([
      { path: "src/bad.ts", content: 'console.log("sentry:", process.env.SENTRY_DSN)' },
    ]);
    expect(dsn.status).toBe("fail");
  });
});

describe("Unit: release audit migration safety (REL-AC-04)", () => {
  const journal = {
    entries: [
      { idx: 0, tag: "0000_a" },
      { idx: 1, tag: "0001_b" },
    ],
  };
  const files = [
    { name: "0000_a.sql", content: "create table a ();" },
    { name: "0001_b.sql", content: "create table b ();" },
  ];
  const snapshots = ["meta/0000_snapshot.json", "meta/0001_snapshot.json"];

  it("accepts a consistent journal, SQL files, and snapshots", () => {
    expect(checkJournalConsistency(journal, files, snapshots).status).toBe("pass");
  });

  it("fails a missing/orphaned migration file", () => {
    expect(checkJournalConsistency(journal, [files[0]!], snapshots).status).toBe("fail");
    expect(
      checkJournalConsistency(
        journal,
        [...files, { name: "0002_orphan.sql", content: "select 1;" }],
        snapshots,
      ).status,
    ).toBe("fail");
  });

  it("fails a destructive op without an allowlist comment and accepts one with it", () => {
    const bad = scanDestructiveOps([
      { name: "0002_destructive.sql", content: "DROP TABLE users;" },
    ]);
    expect(bad.status).toBe("fail");

    const allowed = scanDestructiveOps([
      {
        name: "0002_destructive.sql",
        content:
          "-- migration-phase: contract\n-- allow-destructive: intentional rebuild\nDROP TABLE users;",
      },
    ]);
    expect(allowed.status).toBe("pass");
  });

  it("fails when journaled migrations are not applied", () => {
    expect(checkAppliedMigrations(1, 2).status).toBe("fail");
    expect(checkAppliedMigrations(2, 2).status).toBe("pass");
    expect(checkAppliedMigrations(3, 2).status).toBe("warn");
  });

  it("requires every expand and still-pending contract under application-first", () => {
    expect(checkAppliedMigrations(22, 23, 1).status).toBe("pass");
    expect(checkAppliedMigrations(21, 23, 1).status).toBe("fail");
    // The contract was applied despite being deferred.
    expect(checkAppliedMigrations(23, 23, 1).status).toBe("fail");
  });
});

describe("Unit: verification-debt and report formatting", () => {
  it("blocks an open debt row and passes an empty table", () => {
    const open = [
      "# Verification Debt",
      "",
      "| Item | Deferred in | Payoff |",
      "|---|---|---|",
      "| Theme E2E | Phase 1 | Phase 6 |",
    ].join("\n");
    expect(checkVerificationDebt(open).status).toBe("fail");

    const empty = [
      "# Verification Debt",
      "",
      "| Item | Deferred in | Payoff |",
      "|---|---|---|",
      "",
      "## Resolved",
    ].join("\n");
    expect(checkVerificationDebt(empty).status).toBe("pass");
  });

  it("still passes when the open-debt table is removed entirely (F9)", () => {
    const removedOpenTable = [
      "# Verification Debt",
      "",
      "No open items.",
      "",
      "## Resolved (2026-12-04)",
      "",
      "| Item | Paid off by |",
      "|---|---|",
      "| Theme E2E | Gate 6 run 47293840580 |",
      "| payments tests | run 47279223063 |",
    ].join("\n");
    expect(checkVerificationDebt(removedOpenTable).status).toBe("pass");
  });

  it("renders a markdown section and detects block failures", () => {
    const markdown = renderReportSection("Demo", [
      { check: "x", severity: "block", status: "fail", detail: "bad | value" },
    ]);
    expect(markdown).toContain("## Demo");
    expect(markdown).toContain("bad \\| value");
    expect(isBlockingFailure([{ check: "x", severity: "warn", status: "fail", detail: "" }])).toBe(
      false,
    );
  });
});
