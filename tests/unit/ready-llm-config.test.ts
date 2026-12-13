import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * `/api/ready` reports the LLM check from the **environment**, synchronously.
 *
 * This file exists because an earlier attempt in this PR resolved the admin configuration
 * there (`getEffectiveLlmConfig()`), and CodeRabbit was right to flag it: that is a read
 * of the settings table through the shared application pool, on a probe that a load
 * balancer calls and that ADR-044 describes as having a ~3s budget and "no application
 * dependency being the thing it reports on". A `Promise.race` deadline bounds the
 * *response*, not the query — the work keeps occupying the single per-instance
 * connection after the route has answered. The divergence the change was chasing (stored
 * admin base URL vs ambient env) is real but belongs to `/admin` diagnostics, not to the
 * health gate; see ISS-229's follow-up note in the issue body.
 *
 * So the contract pinned here is: no settings read, no database work beyond the existing
 * connectivity check, and an unambiguous state for each environment shape.
 */

vi.mock("@/infrastructure/db/urls", () => ({
  postgresJsConnectionString: (value: string) => value,
}));

vi.mock("@/modules/email/transport", () => ({
  resolveEmailTransport: () => ({ transport: "resend", blocked: false }),
}));

vi.mock("postgres", () => {
  const sql = Object.assign(async () => [], {
    end: async () => undefined,
  });
  return { default: () => sql };
});

const originalDatabaseUrl = process.env.DATABASE_URL;
const LLM_KEYS = [
  "LLM_BASE_URL",
  "LLM_API_KEY",
  "LLM_MODEL",
  "OPENAI_BASE_URL",
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
  "LLM_AUTH_SCHEME",
] as const;
const originalLlm = Object.fromEntries(LLM_KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  vi.clearAllMocks();
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  for (const key of LLM_KEYS) {
    if (originalLlm[key] === undefined) delete process.env[key];
    else process.env[key] = originalLlm[key] as string;
  }
});

function clearLlmEnv() {
  for (const key of LLM_KEYS) delete process.env[key];
}

async function readiness() {
  const { GET } = await import("@/app/api/ready/route");
  const response = await GET();
  return (await response.json()) as {
    status: string;
    checks: Record<string, string>;
  };
}

describe("Unit: /api/ready reports the LLM check without touching the settings store", () => {
  it("reports an unconfigured provider as not_configured", async () => {
    process.env.DATABASE_URL = "postgres://commerce:commerce@localhost:5434/commerce_bune";
    clearLlmEnv();

    const body = await readiness();
    expect(body.checks.llm).toBe("not_configured");
  });

  it("reports a fully configured provider as ok", async () => {
    process.env.DATABASE_URL = "postgres://commerce:commerce@localhost:5434/commerce_bune";
    clearLlmEnv();
    process.env.LLM_API_KEY = "sk-test";
    process.env.LLM_BASE_URL = "https://api.openai.com/v1";
    process.env.LLM_MODEL = "gpt-4o-mini";

    const body = await readiness();
    expect(body.checks.llm).toBe("ok");
  });

  it("reports a local provider as ok with no key", async () => {
    process.env.DATABASE_URL = "postgres://commerce:commerce@localhost:5434/commerce_bune";
    clearLlmEnv();
    process.env.LLM_BASE_URL = "http://host.docker.internal:11434/v1";

    const body = await readiness();
    expect(body.checks.llm).toBe("ok");
  });

  it("imports no settings resolver, so the probe cannot acquire the application pool", async () => {
    // Structural guard, not a behavioural one: the point is that this module never gains
    // a settings dependency again by accident.
    const source = await import("node:fs").then((fs) =>
      fs.readFileSync("src/app/api/ready/route.ts", "utf8"),
    );
    expect(source).not.toContain("getEffectiveLlmConfig");
    expect(source).not.toContain("@/modules/settings/runtime");
  });

  it("keeps the database check authoritative for readiness", async () => {
    process.env.DATABASE_URL = "postgres://commerce:commerce@localhost:5434/commerce_bune";
    clearLlmEnv();

    const body = await readiness();
    expect(body.checks.database).toBe("ok");
    expect(body.status).toBe("ready");
  });
});
