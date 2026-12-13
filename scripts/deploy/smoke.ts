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
import { readMigrationPlan, type MigrationPlan } from "../migrations/plan";
import { releaseDir, updateState, type SmokeCheckResult } from "./state";
import { createVercelApiClient, verifySmokeDeploymentTarget } from "./vercel";

/** Workflow guard paired with the deployment-tool version marker. */
export const ISS_269_SMOKE_VERIFICATION_VERSION = 1;

/** The only contract this repository defers to the app-first contract workflow. */
export const DEFERRED_BOOKING_CONTRACT = "0021_booking_valid_time_range";

export type SmokeMode = "strict" | "deferred-contract" | "contract";

/**
 * Contract smoke runs in maintenance mode and remains strict about the applied
 * journal; `--deferred-contract` is the narrow app-first mode that expects the
 * booking contract to be the one pending entry. Combining them is a mistake,
 * not a broader exemption.
 */
export function resolveSmokeMode(argv: readonly string[]): SmokeMode {
  const contract = argv.includes("--contract");
  const deferred = argv.includes("--deferred-contract");
  if (contract && deferred) {
    throw new Error("--contract and --deferred-contract are mutually exclusive");
  }
  if (contract) return "contract";
  if (deferred) return "deferred-contract";
  return "strict";
}

/**
 * Pure migration-count expectation. Normal and contract smoke require every
 * journaled migration; deferred smoke requires exactly booking 0021 to be the
 * sole pending contract, one applied count behind the tag journal.
 */
export function evaluateSmokeMigrationCount(
  plan: Pick<MigrationPlan, "applied" | "journalCount" | "pending" | "expand" | "contract">,
  mode: SmokeMode,
): { ok: boolean; detail: string } {
  const summary = `${plan.applied}/${plan.journalCount} applied`;
  if (mode !== "deferred-contract") {
    const fullyApplied = plan.applied === plan.journalCount && plan.pending.length === 0;
    return {
      ok: fullyApplied,
      detail: fullyApplied
        ? summary
        : `${summary}; pending: ${plan.pending.join(", ") || "(none)"}`,
    };
  }

  const exactlyBookingPending =
    plan.applied === plan.journalCount - 1 &&
    plan.pending.length === 1 &&
    plan.pending[0] === DEFERRED_BOOKING_CONTRACT &&
    plan.contract.length === 1 &&
    plan.contract[0] === DEFERRED_BOOKING_CONTRACT &&
    plan.expand.length === 0;

  return {
    ok: exactlyBookingPending,
    detail: exactlyBookingPending
      ? `${summary} (deferred contract: ${DEFERRED_BOOKING_CONTRACT})`
      : `${summary}; deferred contract requires ${DEFERRED_BOOKING_CONTRACT} as the sole pending migration; pending: ${
          plan.pending.join(", ") || "(none)"
        }`,
  };
}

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

/**
 * Detect a localhost *URL*, not the word in operator copy. The old check
 * matched bare `localhost` anywhere in the HTML, so help text such as
 * "localhost endpoints are exempt" failed every page.
 */
export function findLocalhostLeak(html: string): string | null {
  const patterns = [
    /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i,
    /\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i,
    /(?:^|[\s"'(=])(?:localhost|127\.0\.0\.1):\d+/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return match[0];
  }
  return null;
}

/** A followed redirect is acceptable only if its final host is an assigned host. */
export function responseUsesConfiguredHost(responseUrl: string, allowedHosts: string[]): boolean {
  try {
    const host = new URL(responseUrl).host.toLowerCase();
    return allowedHosts.some((allowed) => {
      try {
        const expected = new URL(
          allowed.includes("://") ? allowed : `https://${allowed}`,
        ).host.toLowerCase();
        return host === expected;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

/** Validate a manually handled redirect destination, not the original response URL. */
export function redirectLocationUsesConfiguredHost(
  requestUrl: string,
  location: string | null,
  allowedHosts: string[],
): boolean {
  if (!location?.trim()) return false;
  try {
    const destination = new URL(location, requestUrl);
    if (
      destination.protocol !== "https:" ||
      destination.username ||
      destination.password ||
      destination.port
    ) {
      return false;
    }
    const hostname = destination.hostname.toLowerCase().replace(/\.$/, "");
    return allowedHosts.some((allowed) => {
      try {
        const expected = new URL(allowed.includes("://") ? allowed : `https://${allowed}`);
        return (
          expected.protocol === "https:" &&
          !expected.username &&
          !expected.password &&
          !expected.port &&
          expected.hostname.toLowerCase().replace(/\.$/, "") === hostname
        );
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG;
  const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA ?? "unknown";
  const mode = resolveSmokeMode(process.argv);
  // Contract migrations run while MAINTENANCE_MODE is active, so storefront
  // pages are expected to answer 503 rather than 200.
  const contractMode = mode === "contract";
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

  const baseHost = new URL(baseUrl).host.toLowerCase();
  const configuredHosts = (argValue("--allowed-hosts") ?? baseHost)
    .split(",")
    .map((host) => {
      try {
        return new URL(host.includes("://") ? host : `https://${host}`).host.toLowerCase();
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  const allowedHosts = new Set(configuredHosts);
  if (!allowedHosts.has(baseHost)) {
    throw new Error(`Smoke base host ${baseHost} is not among verified production aliases`);
  }
  const testedDeploymentId = argValue("--deployment-id");
  const testedSha = argValue("--tested-sha") ?? sha;
  const previewSmoke = process.argv.includes("--preview");
  if (!testedDeploymentId && mode !== "contract" && !previewSmoke) {
    throw new Error("--deployment-id is required for release and rollback smoke");
  }
  const vercelToken = process.env.VERCEL_TOKEN;
  const vercelProjectId = process.env.VERCEL_PROJECT_ID;
  if (testedDeploymentId && (!vercelToken || !vercelProjectId)) {
    throw new Error("VERCEL_TOKEN and VERCEL_PROJECT_ID are required to verify the smoke target");
  }
  const vercelClient = testedDeploymentId
    ? createVercelApiClient(vercelProjectId!, process.env.VERCEL_ORG_ID ?? "", vercelToken!)
    : undefined;
  const responseHost = (response: Response): string => {
    try {
      return new URL(response.url).host.toLowerCase();
    } catch {
      return "unknown";
    }
  };
  const sameHost = (response: Response): boolean =>
    responseUsesConfiguredHost(response.url, [...allowedHosts]);
  const hostDetail = (response: Response): string =>
    `final host ${responseHost(response)}${sameHost(response) ? "" : ` (expected one of ${[...allowedHosts].join(", ")})`}`;

  const checks: SmokeCheckResult[] = [];
  if (testedDeploymentId && vercelClient) {
    try {
      await verifySmokeDeploymentTarget({
        client: vercelClient,
        projectId: vercelProjectId!,
        deploymentId: testedDeploymentId,
        sha: testedSha,
        expectedHosts: [...allowedHosts],
      });
      checks.push(
        check(
          "deployment-target-before-smoke",
          true,
          `${testedDeploymentId} (${testedSha}) owns configured aliases`,
        ),
      );
    } catch (error) {
      checks.push(
        check(
          "deployment-target-before-smoke",
          false,
          error instanceof Error ? error.message : String(error),
        ),
      );
      const failed = {
        baseUrl,
        allowedHosts: [...allowedHosts],
        requestedDeploymentId: testedDeploymentId,
        requestedSha: testedSha,
        probesRun: false,
        verificationFailed: true,
        passed: false,
        checks,
      };
      fs.mkdirSync(releaseDir(tag), { recursive: true });
      fs.writeFileSync(
        path.join(releaseDir(tag), "smoke.json"),
        `${JSON.stringify(failed, null, 2)}\n`,
        "utf8",
      );
      if (process.env.GITHUB_OUTPUT) {
        fs.appendFileSync(process.env.GITHUB_OUTPUT, "target_verification_failed=true\n", "utf8");
      }
      updateState(tag, sha, {
        smoke: {
          passed: false,
          checks,
          baseUrl,
          requestedDeploymentId: testedDeploymentId,
          requestedSha: testedSha,
          probesRun: false,
          verificationFailed: true,
          allowedHosts: [...allowedHosts],
        },
      });
      console.error(
        `[FAIL] deployment-target-before-smoke: ${checks.at(-1)?.detail ?? "verification failed"}`,
      );
      process.exit(1);
    }
  }

  const health = await fetchWithTimeout(`${baseUrl}/api/health`);
  checks.push(
    check(
      "health",
      health.status === 200 && sameHost(health),
      `status ${health.status}; ${hostDetail(health)}`,
    ),
  );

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
      ready.status === 200 && readyBody.checks?.database === "ok" && sameHost(ready),
      `status ${ready.status}, database ${readyBody.checks?.database ?? "unknown"}; ${hostDetail(ready)}`,
    ),
  );

  for (const pathname of ["/en", "/es-MX", ...LEGAL_SMOKE_PATHS]) {
    const response = await fetchWithTimeout(`${baseUrl}${pathname}`);
    const html = await response.text();
    const localhostLeak = findLocalhostLeak(html);
    const expectedStatus = contractMode ? 503 : 200;
    checks.push(
      check(
        `page:${pathname}`,
        response.status === expectedStatus && !localhostLeak && sameHost(response),
        `status ${response.status} (expected ${expectedStatus}); ${hostDetail(response)}${
          localhostLeak ? `, localhost URL in HTML (${localhostLeak.trim()})` : ""
        }`,
      ),
    );
  }

  const adminUrl = `${baseUrl}/en/admin`;
  const admin = await fetchWithTimeout(adminUrl, { redirect: "manual" });
  const adminRedirectHostOk = redirectLocationUsesConfiguredHost(
    adminUrl,
    admin.headers.get("location"),
    [...allowedHosts],
  );
  checks.push(
    check(
      "admin-redirect",
      admin.status >= 300 && admin.status < 400 && adminRedirectHostOk,
      `status ${admin.status}; redirect destination ${adminRedirectHostOk ? "matches a verified HTTPS host" : "missing, malformed, or not an approved HTTPS host"}`,
    ),
  );

  for (const method of ["GET", "POST"] as const) {
    const response = await fetchWithTimeout(`${baseUrl}/api/jobs/process`, { method });
    checks.push(
      check(
        `cron:${method}`,
        (response.status === 401 || response.status === 503) && sameHost(response),
        `status ${response.status}; ${hostDetail(response)}`,
      ),
    );
  }

  const home = await fetchWithTimeout(`${baseUrl}/en`);
  checks.push(check("production-host", sameHost(home), hostDetail(home)));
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
      const expectation = evaluateSmokeMigrationCount(plan, mode);
      checks.push(check("migration-count", expectation.ok, expectation.detail));
    } finally {
      await sql.end();
    }
  } else {
    checks.push(check("migration-count", true, "skipped: no direct URL in this step"));
  }

  if (testedDeploymentId && vercelClient) {
    try {
      await verifySmokeDeploymentTarget({
        client: vercelClient,
        projectId: vercelProjectId!,
        deploymentId: testedDeploymentId,
        sha: testedSha,
        expectedHosts: [...allowedHosts],
      });
      checks.push(
        check(
          "deployment-target-after-smoke",
          true,
          `${testedDeploymentId} (${testedSha}) remained active`,
        ),
      );
    } catch (error) {
      checks.push(
        check(
          "deployment-target-after-smoke",
          false,
          error instanceof Error ? error.message : String(error),
        ),
      );
    }
  }

  const passed = checks.every((entry) => entry.ok);
  const verificationFailed = checks.some((entry) =>
    entry.name === "deployment-target-before-smoke" ||
    entry.name === "deployment-target-after-smoke"
      ? !entry.ok
      : false,
  );
  fs.mkdirSync(releaseDir(tag), { recursive: true });
  fs.writeFileSync(
    path.join(releaseDir(tag), "smoke.json"),
    `${JSON.stringify({ baseUrl, allowedHosts: [...allowedHosts], testedDeploymentId, testedSha, requestedDeploymentId: testedDeploymentId, requestedSha: testedSha, probesRun: true, verificationFailed, passed, checks }, null, 2)}\n`,
    "utf8",
  );
  updateState(tag, sha, {
    smoke: {
      passed,
      checks,
      baseUrl,
      testedDeploymentId,
      testedSha,
      requestedDeploymentId: testedDeploymentId,
      requestedSha: testedSha,
      probesRun: true,
      verificationFailed,
      allowedHosts: [...allowedHosts],
    },
  });
  if (verificationFailed && process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, "target_verification_failed=true\n", "utf8");
  }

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
