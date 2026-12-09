#!/usr/bin/env npx tsx
/**
 * Incident drill: DB outage → maintenance mode → status page → recovery (ISS-164).
 *
 * ## Why a script and not a checklist
 *
 * The issue's acceptance criteria ask for a runbook "reviewed against a real
 * drill" and one incident "reviewed end-to-end". A prose drill can be written
 * from memory and never run; a script either observed the behaviour or it did
 * not, and its output is the evidence. This is the same reasoning as ISS-159's
 * restore drill: "an untested backup is a hope, not a backup".
 *
 * ## What it actually exercises
 *
 * Against a running server (`--base-url`), it drives the operator sequence the
 * runbook prescribes and asserts what a customer would see at each step:
 *
 *   1. Nominal: the status page reports `ok` and `/api/ready` is 200.
 *   2. Outage simulated: with the database unreachable, `/api/ready` returns
 *      503 — the readiness signal a load balancer would act on.
 *   3. Maintenance mode: the storefront returns the 503 maintenance page, while
 *      `/api/ready` and the status page stay reachable. This is the step that
 *      the runbook depends on and that is easy to get wrong: a status page
 *      hidden behind the maintenance page is useless exactly when needed.
 *   4. Recovery: with maintenance off and the DB back, the storefront serves
 *      again.
 *
 * ## What it cannot do from here
 *
 * It cannot take the database down or flip `MAINTENANCE_MODE` — those are
 * environment changes, and a script that can break production from a laptop is
 * a worse risk than an untested runbook. Each step is therefore driven by the
 * operator (or by a preview deployment's env vars) and the script *verifies*
 * the state. `--phase` selects which assertion to run; the drill record in
 * `reports/drills/` lists the commands in order.
 *
 * Exit codes: 0 all selected phases passed, 1 an assertion failed, 2 usage error.
 */

export interface PhaseResult {
  phase: string;
  ok: boolean;
  /** What was observed, for the drill record. */
  detail: string;
}

export type Phase = "nominal" | "outage" | "maintenance" | "recovery";

export const PHASES: readonly Phase[] = ["nominal", "outage", "maintenance", "recovery"] as const;

export interface Probe {
  (pathname: string, init?: RequestInit): Promise<Response>;
}

function trimBase(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "");
}

/**
 * Each phase states the observation and its expectation in one place, so the
 * drill record can quote `detail` rather than re-describing the check.
 */
export async function runPhase(phase: Phase, baseUrl: string, probe: Probe): Promise<PhaseResult> {
  const base = trimBase(baseUrl);

  if (phase === "nominal") {
    const ready = await probe(`${base}/api/ready`);
    const status = await probe(`${base}/en/status`);
    const body = await status.text();
    const overall = /data-state="(ok|degraded|outage)"/.exec(body)?.[1] ?? "unknown";
    return {
      phase,
      ok: ready.status === 200 && status.status === 200 && overall === "ok",
      detail: `ready=${ready.status} status-page=${status.status} overall=${overall}`,
    };
  }

  if (phase === "outage") {
    // The storefront may still render if it serves cached content, so the
    // readiness endpoint is the assertion: it is what a load balancer reads.
    const ready = await probe(`${base}/api/ready`);
    const status = await probe(`${base}/en/status`);
    const body = await status.text();
    const overall = /data-state="(ok|degraded|outage)"/.exec(body)?.[1] ?? "unknown";
    return {
      phase,
      ok: ready.status === 503 && status.status === 200 && overall === "outage",
      detail: `ready=${ready.status} status-page=${status.status} overall=${overall}`,
    };
  }

  if (phase === "maintenance") {
    const storefront = await probe(`${base}/en`, { redirect: "manual" });
    const ready = await probe(`${base}/api/ready`);
    const status = await probe(`${base}/en/status`);
    const admin = await probe(`${base}/en/admin`, { redirect: "manual" });
    // Admin must answer with something a human can act on: the login redirect
    // (307) for a signed-out operator, or a 2xx. A 5xx means the admin surface
    // died — the operator has nowhere to look and the drill should say so rather
    // than pass because the number was not 503.
    const adminReachable = admin.status === 307 || (admin.status >= 200 && admin.status < 300);
    return {
      phase,
      ok: storefront.status === 503 && status.status === 200 && adminReachable,
      detail: `storefront=${storefront.status} ready=${ready.status} status-page=${status.status} admin=${admin.status}`,
    };
  }

  // recovery
  const storefront = await probe(`${base}/en`, { redirect: "manual" });
  const ready = await probe(`${base}/api/ready`);
  return {
    phase,
    ok: storefront.status === 200 && ready.status === 200,
    detail: `storefront=${storefront.status} ready=${ready.status}`,
  };
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const baseUrl = (
    argValue("--base-url") ??
    process.env.APP_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    ""
  ).trim();

  const phaseArg = argValue("--phase");
  if (!baseUrl) {
    console.error("[incident-drill] --base-url (or APP_URL) is required");
    process.exit(2);
  }
  if (phaseArg && !PHASES.includes(phaseArg as Phase)) {
    console.error(`[incident-drill] --phase must be one of ${PHASES.join(", ")}`);
    process.exit(2);
  }

  const selected = phaseArg ? [phaseArg as Phase] : [...PHASES];
  const probe: Probe = (pathname, init = {}) =>
    fetch(pathname, { ...init, signal: AbortSignal.timeout(15_000) });

  const results: PhaseResult[] = [];
  for (const phase of selected) {
    const result = await runPhase(phase, baseUrl, probe);
    results.push(result);
    console.log(`[incident-drill] ${result.ok ? "PASS" : "FAIL"} ${phase}: ${result.detail}`);
  }

  const failed = results.filter((result) => !result.ok);
  if (failed.length > 0) {
    console.error(`[incident-drill] ${failed.length} phase(s) failed`);
    process.exit(1);
  }
  console.log("[incident-drill] all selected phases passed");
}

if (process.argv[1]?.endsWith("incident-drill.ts")) {
  main().catch((error) => {
    console.error("[incident-drill] failed:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
