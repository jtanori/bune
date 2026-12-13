import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ENV_MANIFEST,
  GITHUB_VARIABLE_NAMES,
  githubNames,
  isGithubVariable,
  validateManifest,
  vercelName,
} from "../../scripts/deploy/env-manifest";
import {
  devValueProblems,
  formatPlan,
  isLocalValue,
  isPlaceholderValue,
  parseArgs,
  parseEnvFile,
  planPush,
  promotionSafetyProblems,
  validateInputs,
} from "../../scripts/deploy/push-env";

const BASE_VALUES: Record<string, string> = {
  APP_URL: "https://shop.bretu.dev",
  NEXT_PUBLIC_APP_URL: "https://shop.bretu.dev",
  CRON_SECRET: "cron-secret-1234567890",
  S3_ENDPOINT: "https://s3.us-east-1.amazonaws.com",
  S3_ACCESS_KEY_ID: "test-access-key-id",
  S3_SECRET_ACCESS_KEY: "test-secret-access-key",
  S3_BUCKET_NAME: "shop-prod",
  // ISS-211 / G-S04: the transport is named, not inferred. SMTP_* stay in the
  // fixture because an operator may still hold them, but they are no longer
  // required by the manifest.
  EMAIL_PROVIDER: "resend",
  SMTP_HOST: "smtp.resend.com",
  SMTP_PORT: "587",
  EMAIL_FROM: "Bretu <no-reply@bretu.dev>",
  RESEND_API_KEY: "re_test_key_123",
  CONTACT_EMAIL: "support@bretu.dev",
  UNSUBSCRIBE_SECRET: "unsubscribe-secret-test-value",
  DATABASE_URL: "postgres://test:test@pooler.test/db?sslmode=require",
  DATABASE_URL_UNPOOLED: "postgres://test:test@direct.test/db?sslmode=require",
  VERCEL_TOKEN: "test-vercel-token",
  VERCEL_ORG_ID: "team_123",
  VERCEL_PROJECT_ID: "prj_123",
  NEON_API_KEY: "test-neon-api-key",
  NEON_PROJECT_ID: "neon-project",
  BACKUP_PASSPHRASE: "test-backup-passphrase",
};

describe("parseEnvFile", () => {
  it("ignores comments and blanks, and parses assignments", () => {
    const parsed = parseEnvFile("# comment\n\nA=1\nB = two \n");
    expect(parsed.errors).toEqual([]);
    expect(parsed.values).toEqual({ A: "1", B: "two" });
  });

  it("strips matching single and double quotes and keeps hashes inside quotes", () => {
    const parsed = parseEnvFile(`A="hello world"\nB='x y'\nC="a#b"\nD=plain#literal`);
    expect(parsed.errors).toEqual([]);
    expect(parsed.values).toEqual({
      A: "hello world",
      B: "x y",
      C: "a#b",
      D: "plain#literal",
    });
  });

  it("strips unquoted inline comments and ignores text after quoted values", () => {
    const parsed = parseEnvFile(
      [
        "APP_URL=https://shop.bretu.dev # production origin",
        "SMTP_PORT=587  # resend",
        "HASH=plain#literal",
        'QUOTED="a # b" # trailing',
        "SINGLE='c # d' # trailing",
      ].join("\n"),
    );
    expect(parsed.errors).toEqual([]);
    expect(parsed.values).toEqual({
      APP_URL: "https://shop.bretu.dev",
      SMTP_PORT: "587",
      HASH: "plain#literal",
      QUOTED: "a # b",
      SINGLE: "c # d",
    });
  });

  it("rejects text after a closing quote that is not a comment", () => {
    const parsed = parseEnvFile('A="value"junk\n');
    expect(parsed.values).toEqual({});
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]).toContain("unexpected characters after closing quote");
  });

  it("supports export and values containing '='", () => {
    const parsed = parseEnvFile("export A=1\nB=a=b=c\n");
    expect(parsed.errors).toEqual([]);
    expect(parsed.values).toEqual({ A: "1", B: "a=b=c" });
  });

  it("reports malformed lines, duplicate keys, and unterminated quotes without echoing values", () => {
    const parsed = parseEnvFile('NO_EQUALS\nA=1\nA=2\nB="unterminated\n');
    expect(parsed.errors).toHaveLength(3);
    expect(parsed.values).toEqual({ A: "1" });
    expect(parsed.errors.join("\n")).not.toContain('B="');
  });
});

describe("manifest", () => {
  it("is internally consistent", () => {
    expect(validateManifest()).toEqual([]);
  });

  it("maps runtime and migration URLs to separate GitHub names", () => {
    const entry = ENV_MANIFEST.find((item) => item.source === "DATABASE_URL_UNPOOLED");
    expect(entry?.targets).toBe("github");
    expect(githubNames(entry!)).toEqual(["PROD_DATABASE_URL_UNPOOLED"]);
    const runtime = ENV_MANIFEST.find((item) => item.source === "DATABASE_URL");
    expect(runtime?.targets).toBe("both");
    expect(githubNames(runtime!)).toEqual(["PROD_DATABASE_URL"]);
  });

  it("copies production email configuration to release preflight", () => {
    for (const source of [
      "EMAIL_PROVIDER",
      "EMAIL_FROM",
      "RESEND_API_KEY",
      "CONTACT_EMAIL",
      "UNSUBSCRIBE_SECRET",
      "EMAIL_REPLY_TO",
    ]) {
      const entry = ENV_MANIFEST.find((item) => item.source === source)!;
      expect(entry.targets).toBe("both");
      expect(githubNames(entry)).toEqual([`PROD_${source}`]);
    }
  });

  it("keeps deploy credentials GitHub-only and unprefixed", () => {
    for (const source of [
      "VERCEL_TOKEN",
      "VERCEL_ORG_ID",
      "VERCEL_PROJECT_ID",
      "NEON_API_KEY",
      "NEON_PROJECT_ID",
    ]) {
      const entry = ENV_MANIFEST.find((item) => item.source === source);
      expect(entry?.targets).toBe("github");
      expect(githubNames(entry!)).toEqual([source]);
    }
  });

  it("keeps owner bootstrap temporary and Vercel-only", () => {
    for (const source of ["OWNER_SETUP_TOKEN", "OWNER_SETUP_EMAIL"]) {
      const entry = ENV_MANIFEST.find((item) => item.source === source);
      expect(entry?.targets).toBe("vercel");
      expect(entry?.temporary).toBe(true);
    }
  });

  it("marks development-only keys as never pushed", () => {
    for (const source of ["MAILPIT_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL"]) {
      expect(ENV_MANIFEST.find((item) => item.source === source)?.targets).toBe("never");
    }
  });

  it("models release controls as repository variables", () => {
    for (const name of GITHUB_VARIABLE_NAMES) {
      const entry = ENV_MANIFEST.find((item) => item.source === name);
      expect(entry?.targets).toBe("github");
      expect(isGithubVariable(entry!)).toBe(true);
    }
  });

  it("uses the source name as the default Vercel name", () => {
    const entry = ENV_MANIFEST.find((item) => item.source === "APP_URL");
    expect(vercelName(entry!)).toBe("APP_URL");
  });
});

describe(".env.production.example", () => {
  const parsed = parseEnvFile(fs.readFileSync(path.resolve(".env.production.example"), "utf8"));
  const pushed = ENV_MANIFEST.filter((entry) => entry.targets !== "never").map(
    (entry) => entry.source,
  );

  it("parses without errors and keeps only the explicit safe override nonblank", () => {
    expect(parsed.errors).toEqual([]);
    expect(
      Object.fromEntries(Object.entries(parsed.values).filter(([, value]) => value !== "")),
    ).toEqual({ EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "false" });
  });

  it("satisfies the override guard with an explicit false", () => {
    expect(
      promotionSafetyProblems(
        parsed.values,
        { target: "vercel" },
        planPush(parsed.values, { target: "vercel" }),
      ),
    ).toEqual([]);
  });

  it("contains exactly the manifest's pushed keys", () => {
    expect(Object.keys(parsed.values).sort()).toEqual([...pushed].sort());
  });
});

describe("validateInputs", () => {
  it("requires Vercel keys for the Vercel target only", () => {
    const values = {
      APP_URL: BASE_VALUES.APP_URL!,
      NEXT_PUBLIC_APP_URL: BASE_VALUES.NEXT_PUBLIC_APP_URL!,
      EMAIL_FROM: BASE_VALUES.EMAIL_FROM!,
    };
    const vercel = validateInputs(values, { target: "vercel" });
    expect(vercel.missing).toContain("DATABASE_URL");
    expect(vercel.missing).not.toContain("DATABASE_URL_UNPOOLED");
    expect(vercel.missing).not.toContain("VERCEL_TOKEN");

    const github = validateInputs(values, { target: "github" });
    expect(github.missing).toContain("DATABASE_URL_UNPOOLED");
    expect(github.missing).toContain("VERCEL_TOKEN");
    expect(github.missing).toContain("DATABASE_URL");
  });

  it("validates only selected keys when --only is used", () => {
    const result = validateInputs(
      { APP_URL: BASE_VALUES.APP_URL! },
      { target: "all", only: new Set(["APP_URL"]) },
    );
    expect(result.missing).toEqual([]);
    expect(result.errors).toEqual([]);
  });

  it("does not require a skipped key", () => {
    const result = validateInputs(
      { APP_URL: BASE_VALUES.APP_URL! },
      { target: "vercel", skip: new Set(["DATABASE_URL", "NEXT_PUBLIC_APP_URL", "EMAIL_FROM"]) },
    );
    expect(result.missing).not.toContain("DATABASE_URL");
  });

  it("reports unknown --only and --skip keys", () => {
    const result = validateInputs({}, { target: "all", only: new Set(["NOPE"]) });
    expect(result.errors).toContain("unknown --only key: NOPE");
  });

  it("rejects a known --only key that can never produce a planned write", () => {
    const never = validateInputs({}, { target: "all", only: new Set(["BETTER_AUTH_SECRET"]) });
    expect(never.errors).toContain("--only BETTER_AUTH_SECRET: never pushed by this tool");

    const wrongTarget = validateInputs(
      {},
      { target: "vercel", only: new Set(["DATABASE_URL_UNPOOLED"]) },
    );
    expect(wrongTarget.errors).toContain(
      "--only DATABASE_URL_UNPOOLED: not selected by --target vercel",
    );

    const temporary = validateInputs({}, { target: "all", only: new Set(["OWNER_SETUP_TOKEN"]) });
    expect(temporary.errors).toContain(
      "--only OWNER_SETUP_TOKEN: temporary key requires --include-temp",
    );
  });

  it("accepts an --only key that applies to the chosen target", () => {
    const result = validateInputs(
      { APP_URL: BASE_VALUES.APP_URL! },
      { target: "all", only: new Set(["APP_URL"]) },
    );
    expect(result.errors).toEqual([]);
  });

  it("flags localhost, dev S3 credentials, and CI webhook secrets before writes", () => {
    const local = validateInputs(
      {
        APP_URL: "http://localhost:3000",
        STRIPE_SECRET_KEY: "test-stripe-secret",
        STRIPE_WEBHOOK_SECRET: "whsec_test_ci_secret",
        S3_ACCESS_KEY_ID: "commerce",
        S3_SECRET_ACCESS_KEY: "commerce-dev",
      },
      { target: "vercel" },
    );
    const sources = local.invalid.map((item) => item.source);
    expect(sources).toContain("APP_URL");
    expect(sources).toContain("STRIPE_WEBHOOK_SECRET");
    expect(sources).toContain("S3_ACCESS_KEY_ID");
    expect(sources).toContain("S3_SECRET_ACCESS_KEY");
    expect(local.invalid.flatMap((item) => item.problems).join(" ")).not.toContain(
      "test-stripe-secret",
    );
  });

  it("does not mistake an email display name for a placeholder", () => {
    expect(
      devValueProblems(
        ENV_MANIFEST.find((entry) => entry.source === "EMAIL_FROM")!,
        "Bretu <no-reply@bretu.dev>",
      ),
    ).toEqual([]);
  });

  it("detects placeholders and local values", () => {
    expect(isPlaceholderValue("https://example.com")).toBe(true);
    expect(isPlaceholderValue("replace-with-a-secret")).toBe(true);
    expect(isPlaceholderValue("Bretu <no-reply@bretu.dev>")).toBe(false);
    expect(isLocalValue("http://127.0.0.1:3000")).toBe(true);
    expect(isLocalValue("https://shop.bretu.dev")).toBe(false);
  });

  it("enforces the pooled/direct database URL contract", () => {
    const pooled = ENV_MANIFEST.find((entry) => entry.source === "DATABASE_URL")!;
    const direct = ENV_MANIFEST.find((entry) => entry.source === "DATABASE_URL_UNPOOLED")!;
    const neonPooled = "postgres://u:p@ep-x-pooler.us-east-2.aws.neon.tech/db?sslmode=require";
    const neonDirect = "postgres://u:p@ep-x.us-east-2.aws.neon.tech/db?sslmode=require";

    expect(devValueProblems(direct, neonPooled)).toContain(
      "must be the direct (non-pooled) Neon endpoint",
    );
    expect(devValueProblems(pooled, neonDirect)).toContain(
      "must be the pooled Neon runtime endpoint",
    );
    expect(devValueProblems(pooled, neonPooled)).toEqual([]);
    expect(devValueProblems(direct, neonDirect)).toEqual([]);
    expect(
      devValueProblems(pooled, "postgres://commerce:commerce@db.internal:5432/commerce"),
    ).toEqual([]);
  });
});

describe("planPush", () => {
  /**
   * ISS-228: the template tells an operator that ending a maintenance window needs
   * `--force`, because a blank is skipped. That is a claim about this planner, so
   * it is asserted here rather than trusted to a comment.
   */
  it("skips a blank value even when the remote key exists, so a blank clears nothing", () => {
    const plan = planPush(
      { ...BASE_VALUES, MAINTENANCE_MODE: "" },
      {
        target: "vercel",
        existing: {
          vercel: new Set(["MAINTENANCE_MODE"]),
          githubSecrets: new Set(),
          githubVariables: new Set(),
        },
      },
    );
    const entry = plan.entries.find((item) => item.source === "MAINTENANCE_MODE")!;
    expect(entry).toBeDefined();
    expect(entry.action).toBe("skip");
    expect(entry.reason).toBe("empty");
    // Nothing to write, so the remote "true" survives — which is exactly why the
    // runbook says to push an explicit "false" with --force.
  });

  it("overwrites with an explicit value when --force is passed", () => {
    const plan = planPush(
      { ...BASE_VALUES, MAINTENANCE_MODE: "false" },
      {
        target: "vercel",
        force: true,
        existing: {
          vercel: new Set(["MAINTENANCE_MODE"]),
          githubSecrets: new Set(),
          githubVariables: new Set(),
        },
      },
    );
    const entry = plan.entries.find((item) => item.source === "MAINTENANCE_MODE")!;
    expect(entry.action).toBe("update");
  });

  it("plans Vercel-only keys for the Vercel target", () => {
    const plan = planPush(BASE_VALUES, { target: "vercel" });
    const sources = plan.entries.map((entry) => entry.source);
    expect(sources).toContain("DATABASE_URL");
    expect(sources).not.toContain("DATABASE_URL_UNPOOLED");
    expect(sources).not.toContain("VERCEL_TOKEN");
    expect(plan.missing).toEqual([]);
    expect(plan.invalid).toEqual([]);
  });

  it("plans both GitHub names and PROD_ names for the GitHub target", () => {
    const plan = planPush(BASE_VALUES, { target: "github" });
    const names = plan.entries.map((entry) => entry.remoteName);
    expect(names).toContain("PROD_DATABASE_URL");
    expect(names).toContain("PROD_DATABASE_URL_UNPOOLED");
    expect(names).toContain("PROD_APP_URL");
    expect(names).toContain("VERCEL_TOKEN");
    expect(names).not.toContain("DATABASE_URL");
  });

  it("honours --only and --skip", () => {
    const only = planPush(BASE_VALUES, { target: "all", only: new Set(["APP_URL"]) });
    expect(only.entries.map((entry) => entry.source)).toEqual(["APP_URL", "APP_URL"]);

    const skip = planPush(BASE_VALUES, { target: "vercel", skip: new Set(["CRON_SECRET"]) });
    expect(skip.entries.some((entry) => entry.source === "CRON_SECRET")).toBe(false);
  });

  it("excludes temporary keys unless --include-temp is set", () => {
    const values = { ...BASE_VALUES, OWNER_SETUP_TOKEN: "owner-token-value" };
    const without = planPush(values, { target: "vercel" });
    expect(without.entries.find((entry) => entry.source === "OWNER_SETUP_TOKEN")?.action).toBe(
      "skip",
    );
    const withTemp = planPush(values, { target: "vercel", includeTemp: true });
    expect(withTemp.entries.find((entry) => entry.source === "OWNER_SETUP_TOKEN")?.action).toBe(
      "create",
    );
  });

  it("skips existing keys and updates them only with --force", () => {
    const existing = {
      vercel: new Set(["APP_URL"]),
      githubSecrets: new Set<string>(),
      githubVariables: new Set<string>(),
    };
    const skipped = planPush(BASE_VALUES, { target: "vercel", existing });
    expect(skipped.entries.find((entry) => entry.remoteName === "APP_URL")).toMatchObject({
      action: "skip",
      reason: "no-force",
    });
    const forced = planPush(BASE_VALUES, { target: "vercel", existing, force: true });
    expect(forced.entries.find((entry) => entry.remoteName === "APP_URL")?.action).toBe("update");
  });

  it("never includes values in formatted output", () => {
    const sentinel = "sentinel-value-do-not-print-7f3a";
    const values = {
      ...BASE_VALUES,
      APP_URL: `http://localhost/${sentinel}`,
      NEXT_PUBLIC_APP_URL: `https://shop.bretu.dev/${sentinel}`,
    };
    const validation = validateInputs(values, { target: "all" });
    const plan = planPush(values, { target: "all" });
    const output = [
      ...formatPlan(plan, false),
      ...formatPlan({ ...validation, entries: [] }, false),
    ].join("\n");
    expect(output).not.toContain(sentinel);
    expect(output).not.toContain("test-stripe-secret");
  });
});

describe("parseArgs", () => {
  it("parses the documented flags", () => {
    const options = parseArgs([
      "--file",
      ".env.production",
      "--target=vercel",
      "--apply",
      "--force",
      "--only",
      "APP_URL,CRON_SECRET",
      "--skip",
      "S2",
      "--include-temp",
    ]);
    expect(options.file).toBe(".env.production");
    expect(options.target).toBe("vercel");
    expect(options.apply).toBe(true);
    expect(options.force).toBe(true);
    expect([...options.only!]).toEqual(["APP_URL", "CRON_SECRET"]);
    expect([...options.skip!]).toEqual(["S2"]);
    expect(options.includeTemp).toBe(true);
  });

  it("rejects --check with --apply and unknown targets", () => {
    expect(() => parseArgs(["--check", "--apply"])).toThrow(/mutually exclusive/);
    expect(() => parseArgs(["--target", "staging"])).toThrow(/vercel, github, or all/);
  });
});

describe("promotion safety", () => {
  it("rejects a blank selected Mailpit override without printing values", () => {
    const options = { target: "all" as const };
    const values = { ...BASE_VALUES, RESEND_API_KEY: "secret-do-not-print" };
    const problems = promotionSafetyProblems(values, options, planPush(values, options));
    expect(problems.join(" ")).toContain("explicitly");
    expect(problems.join(" ")).not.toContain("secret-do-not-print");
  });
  it("rejects skipped existing keys in all-target promotion unless explicitly forced", () => {
    const values = { ...BASE_VALUES, EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "false" };
    const existing = {
      vercel: new Set(["EMAIL_FROM"]),
      githubSecrets: new Set<string>(),
      githubVariables: new Set<string>(),
    };
    const options = { target: "all" as const, existing };
    expect(promotionSafetyProblems(values, options, planPush(values, options)).join(" ")).toContain(
      "--force",
    );
    const force = { ...options, force: true };
    expect(promotionSafetyProblems(values, force, planPush(values, force))).toEqual([]);
  });

  /**
   * Documents the promotion guard's actual coverage, which the provider guide got wrong:
   * loopback is rejected, `host.docker.internal` is not. Pinned here so the gap is a
   * recorded behaviour rather than a documentation claim nobody checks. Aligning the
   * guard with the intended policy is a product decision, not a review fix.
   */
  describe("keyless local endpoints and promotion", () => {
    it("rejects loopback base URLs", () => {
      for (const baseUrl of [
        "http://localhost:11434/v1",
        "http://127.0.0.1:11434/v1",
        "http://0.0.0.0:11434/v1",
        "http://[::1]:11434/v1",
      ]) {
        const plan = planPush({ LLM_BASE_URL: baseUrl }, { target: "vercel", force: true });
        const entry = plan.entries.find((item) => item.source === "LLM_BASE_URL");
        expect(entry, baseUrl).toBeUndefined();
      }
    });

    it("does NOT reject host.docker.internal - a known gap in the guard", () => {
      const plan = planPush(
        { LLM_BASE_URL: "http://host.docker.internal:11434/v1" },
        { target: "vercel", force: true },
      );
      const entry = plan.entries.find((item) => item.source === "LLM_BASE_URL");
      // `create` is the whole point: the guard let it through far enough to be pushed.
      expect(entry?.action).toBe("create");
    });
  });
});
