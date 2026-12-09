import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const repoRoot = process.cwd();

function runChecker(
  script: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", path.join(repoRoot, "scripts", script), ...args],
      { cwd: repoRoot, env },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      stderr += "\n[test] checker timed out after 90s";
    }, 90_000);
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

const tempRoots: string[] = [];

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "release-audit-"));
  tempRoots.push(root);
  return root;
}

afterAll(() => {
  for (const root of tempRoots) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const validProdEnv: Record<string, string> = {
  DATABASE_URL:
    "postgres://app:pass@db-pooler.prod.example.com:5432/commerce?sslmode=verify-full&sslrootcert=system",
  DATABASE_URL_UNPOOLED:
    "postgres://migrator:pass@db.prod.example.com:5432/commerce?sslmode=verify-full&sslrootcert=system",
  NEXT_PUBLIC_APP_URL: "https://shop.example.com",
  APP_URL: "https://shop.example.com",
  STRIPE_SECRET_KEY: "sk_live_example",
  STRIPE_WEBHOOK_SECRET: "whsec_live_example",
  CONEKTA_PRIVATE_KEY: "key_live_example",
  CONEKTA_WEBHOOK_SECRET: "conekta_live_example",
  CRON_SECRET: "a-very-long-random-cron-secret",
  S3_ACCESS_KEY_ID: "AKIAPRODUCTION",
  S3_SECRET_ACCESS_KEY: "production-secret",
  S3_ENDPOINT: "https://s3.amazonaws.com",
  // ISS-211 / G-S04: a production env must name a transport that delivers.
  // `SMTP_HOST` alone was never enough — nothing read it.
  EMAIL_PROVIDER: "resend",
  RESEND_API_KEY: "re_production_key",
  // ISS-127: production email contract additions.
  EMAIL_FROM: "Store <no-reply@shop.example.com>",
  CONTACT_EMAIL: "support@shop.example.com",
  UNSUBSCRIBE_SECRET: "unsubscribe-secret-production-value",
  LLM_API_KEY: "llm-key",
  LLM_MODEL: "gpt-4o",
  LLM_BASE_URL: "https://api.openai.com/v1",
  SENTRY_DSN: "https://sentry.example.com/1",
};

describe("Integration: release audit negative paths (REL-AC-01..04)", () => {
  it("env-contract exits 0 on a valid production env and 1 on a missing BLOCK var", async () => {
    const good = await runChecker("check-env-contract.ts", [], {
      ...process.env,
      ...validProdEnv,
    });
    expect(good.status, good.stderr).toBe(0);

    const bad = await runChecker("check-env-contract.ts", [], {
      ...process.env,
      ...validProdEnv,
      DATABASE_URL: "",
    });
    expect(bad.status).toBe(1);
    expect(`${bad.stdout}${bad.stderr}`).toContain("database-url");
  }, 60_000);

  it("security-smoke exits 1 on a seeded secret log and 0 on a clean tree", async () => {
    const root = tempRoot();
    fs.mkdirSync(path.join(root, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "src", "bad.ts"),
      "console.log(process.env.STRIPE_SECRET_KEY)\n",
      "utf8",
    );

    const bad = await runChecker("check-security-smoke.ts", ["--root", root]);
    expect(bad.status).toBe(1);
    expect(`${bad.stdout}${bad.stderr}`).toContain("log-hygiene");

    fs.writeFileSync(path.join(root, "src", "bad.ts"), "export const ok = 1;\n", "utf8");
    const good = await runChecker("check-security-smoke.ts", ["--root", root]);
    expect(good.status, `${good.stdout}${good.stderr}`).toBe(0);
  }, 60_000);

  it("migration-safety fixture exits 1 without an allow-destructive comment and 0 with it", async () => {
    const root = tempRoot();
    fs.mkdirSync(path.join(root, "drizzle", "meta"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "drizzle", "meta", "_journal.json"),
      JSON.stringify({
        version: "7",
        dialect: "postgresql",
        entries: [
          { idx: 0, tag: "0000_a", breakpoints: true },
          { idx: 1, tag: "0001_b", breakpoints: true },
        ],
      }),
      "utf8",
    );
    fs.writeFileSync(
      path.join(root, "drizzle", "0000_a.sql"),
      "-- migration-phase: expand\ncreate table a ();\n",
      "utf8",
    );
    fs.writeFileSync(path.join(root, "drizzle", "0001_b.sql"), "DROP TABLE users;\n", "utf8");
    fs.writeFileSync(path.join(root, "drizzle", "meta", "0000_snapshot.json"), "{}", "utf8");
    fs.writeFileSync(path.join(root, "drizzle", "meta", "0001_snapshot.json"), "{}", "utf8");

    const bad = await runChecker("check-migration-safety.ts", ["--root", root, "--no-db"]);
    expect(bad.status).toBe(1);
    expect(`${bad.stdout}${bad.stderr}`).toContain("migration-destructive-ops");

    fs.writeFileSync(
      path.join(root, "drizzle", "0001_b.sql"),
      "-- migration-phase: contract\n-- allow-destructive: fixture rebuild\nDROP TABLE users;\n",
      "utf8",
    );
    const good = await runChecker("check-migration-safety.ts", ["--root", root, "--no-db"]);
    expect(good.status, `${good.stdout}${good.stderr}`).toBe(0);
  }, 60_000);

  it("verification-debt exits 1 with an open row and 0 when empty", async () => {
    const root = tempRoot();
    fs.mkdirSync(path.join(root, "docs", "planning"), { recursive: true });
    const file = path.join(root, "docs", "planning", "VERIFICATION-DEBT.md");
    fs.writeFileSync(
      file,
      "# Verification Debt\n\n| Item | Deferred in | Payoff |\n|---|---|---|\n| Theme E2E | Phase 1 | Phase 6 |\n",
      "utf8",
    );

    const bad = await runChecker("check-verification-debt.ts", ["--root", root]);
    expect(bad.status).toBe(1);
    expect(`${bad.stdout}${bad.stderr}`).toContain("verification-debt");

    fs.writeFileSync(
      file,
      "# Verification Debt\n\n| Item | Deferred in | Payoff |\n|---|---|---|\n\n## Resolved\n",
      "utf8",
    );
    const good = await runChecker("check-verification-debt.ts", ["--root", root]);
    expect(good.status, `${good.stdout}${good.stderr}`).toBe(0);
  }, 60_000);
});
