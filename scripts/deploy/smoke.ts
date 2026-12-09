#!/usr/bin/env npx tsx
/**
 * Post-deploy smoke (ISS-128 §G). Read-only: it never creates orders, users,
 * bookings, or contact messages. Secrets, cookies, and tokens are never printed.
 */
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { postgresJsConnectionString } from "../../src/infrastructure/db/urls";
import { LEGAL_LOCALES } from "../../src/modules/compliance/types";
import { readMigrationPlan } from "../migrations/plan";
import { releaseDir, updateState, type SmokeCheckResult } from "./state";

/** Public legal routes are part of the release contract, not a repo-variable opt-in. */
export const LEGAL_SMOKE_PATHS = LEGAL_LOCALES.flatMap((locale) =>
  ["privacy", "terms", "cookies", "shipping", "refunds", "accessibility"].map(
    (key) => `/${locale}/${key}`,
  ),
);

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
}

function check(name: string, ok: boolean, detail: string): SmokeCheckResult {
  return { name, ok, detail };
}

async function main(): Promise<void> {
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG;
  const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA ?? "unknown";
  // Contract migrations run while MAINTENANCE_MODE is active, so storefront
  // pages are expected to answer 503 rather than 200.
  const contractMode = process.argv.includes("--contract");
  const baseUrl = (
    argValue("--base-url") ??
    process.env.APP_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    ""
  ).replace(/\/+$/, "");

  if (!tag || !baseUrl) {
    console.error("[release:smoke] --tag and --base-url (or APP_URL) are required");
    process.exit(1);
  }

  const checks: SmokeCheckResult[] = [];

  const health = await fetchWithTimeout(`${baseUrl}/api/health`);
  checks.push(check("health", health.status === 200, `status ${health.status}`));

  const ready = await fetchWithTimeout(`${baseUrl}/api/ready`);
  let readyBody: { checks?: { database?: string } } = {};
  try {
    readyBody = (await ready.json()) as typeof readyBody;
  } catch {
    // The status check below reports the failure without printing the body.
  }
  checks.push(
    check(
      "ready",
      ready.status === 200 && readyBody.checks?.database === "ok",
      `status ${ready.status}, database ${readyBody.checks?.database ?? "unknown"}`,
    ),
  );

  for (const pathname of ["/en", "/es-MX", ...LEGAL_SMOKE_PATHS]) {
    const response = await fetchWithTimeout(`${baseUrl}${pathname}`);
    const html = await response.text();
    const leaksLocalhost = /(?:localhost|127\.0\.0\.1)/i.test(html);
    const expectedStatus = contractMode ? 503 : 200;
    checks.push(
      check(
        `page:${pathname}`,
        response.status === expectedStatus && !leaksLocalhost,
        `status ${response.status} (expected ${expectedStatus})${leaksLocalhost ? ", localhost in HTML" : ""}`,
      ),
    );
  }

  const admin = await fetchWithTimeout(`${baseUrl}/en/admin`, { redirect: "manual" });
  checks.push(
    check("admin-redirect", admin.status >= 300 && admin.status < 400, `status ${admin.status}`),
  );

  for (const method of ["GET", "POST"] as const) {
    const response = await fetchWithTimeout(`${baseUrl}/api/jobs/process`, { method });
    checks.push(
      check(
        `cron:${method}`,
        response.status === 401 || response.status === 503,
        `status ${response.status}`,
      ),
    );
  }

  const home = await fetchWithTimeout(`${baseUrl}/en`);
  const headers = home.headers;
  for (const header of [
    "strict-transport-security",
    "x-content-type-options",
    "referrer-policy",
    "content-security-policy",
  ]) {
    checks.push(check(`header:${header}`, Boolean(headers.get(header)), "present"));
  }

  const directUrl = process.env.DATABASE_URL_UNPOOLED ?? process.env.PROD_DATABASE_URL_UNPOOLED;
  if (directUrl) {
    const sql = postgres(postgresJsConnectionString(directUrl), {
      max: 1,
      connect_timeout: 10,
      onnotice: () => {},
    });
    try {
      const rows = await sql<{ count: number }[]>`
        select count(*)::int as count from drizzle.__drizzle_migrations
      `;
      const applied = rows[0]?.count ?? 0;
      const plan = readMigrationPlan(process.cwd(), applied);
      checks.push(
        check(
          "migration-count",
          applied === plan.journalCount,
          `${applied}/${plan.journalCount} applied`,
        ),
      );
    } finally {
      await sql.end();
    }
  } else {
    checks.push(check("migration-count", true, "skipped: no direct URL in this step"));
  }

  const passed = checks.every((entry) => entry.ok);
  fs.mkdirSync(releaseDir(tag), { recursive: true });
  fs.writeFileSync(
    path.join(releaseDir(tag), "smoke.json"),
    `${JSON.stringify({ baseUrl, passed, checks }, null, 2)}\n`,
    "utf8",
  );
  updateState(tag, sha, { smoke: { passed, checks } });

  for (const entry of checks) {
    const line = `[${entry.ok ? "PASS" : "FAIL"}] ${entry.name}: ${entry.detail}`;
    if (entry.ok) console.log(line);
    else console.error(line);
  }

  if (!passed) {
    console.error("[release:smoke] FAILED");
    process.exit(1);
  }
  console.log("[release:smoke] passed");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[release:smoke] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
