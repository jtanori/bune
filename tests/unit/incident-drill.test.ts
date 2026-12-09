/**
 * Unit: incident drill phases (ISS-164).
 *
 * The drill's value is that it *fails* when the runbook's assumptions break.
 * So these tests feed it the wrong world and assert it refuses to pass —
 * otherwise the script is a certificate printer.
 *
 * The specific assumption worth protecting is the maintenance-mode one: the
 * status page must stay reachable while the storefront returns 503. A future
 * change that adds `/status` behind the maintenance gate would make the page
 * useless in exactly the moment the runbook tells an operator to link it.
 */

import { describe, expect, it } from "vitest";
import { PHASES, runPhase, type Probe } from "../../scripts/deploy/incident-drill";

const BASE = "https://shop.example.test";

/** Builds a probe from a path → (status, body) table. */
function probeFor(
  table: Record<string, { status: number; body?: string }>,
): Probe {
  return async (pathname: string) => {
    const path = pathname.replace(BASE, "");
    const entry = table[path];
    if (!entry) throw new Error(`unexpected probe for ${path}`);
    return new Response(entry.body ?? "", { status: entry.status });
  };
}

const statusPage = (overall: string) => ({
  status: 200,
  body: `<div data-testid="status-overall" data-state="${overall}"></div>`,
});

describe("Unit: incident drill (ISS-164)", () => {
  it("runs the four phases in the runbook's order", () => {
    expect([...PHASES]).toEqual(["nominal", "outage", "maintenance", "recovery"]);
  });

  it("passes the nominal phase only when readiness and the page both agree", async () => {
    const result = await runPhase(
      "nominal",
      BASE,
      probeFor({ "/api/ready": { status: 200 }, "/en/status": statusPage("ok") }),
    );
    expect(result.ok).toBe(true);
    expect(result.detail).toContain("overall=ok");
  });

  it("fails the nominal phase when the status page claims an outage", async () => {
    const result = await runPhase(
      "nominal",
      BASE,
      probeFor({ "/api/ready": { status: 200 }, "/en/status": statusPage("outage") }),
    );
    expect(result.ok).toBe(false);
  });

  it("passes the outage phase only when readiness says 503 and the page says outage", async () => {
    const result = await runPhase(
      "outage",
      BASE,
      probeFor({ "/api/ready": { status: 503 }, "/en/status": statusPage("outage") }),
    );
    expect(result.ok).toBe(true);
  });

  it("fails the outage phase when the page still claims everything is fine", async () => {
    // The failure this guards: a status page that cannot see the database
    // reporting `ok` because the probe swallowed the error.
    const result = await runPhase(
      "outage",
      BASE,
      probeFor({ "/api/ready": { status: 503 }, "/en/status": statusPage("ok") }),
    );
    expect(result.ok).toBe(false);
  });

  it("passes maintenance only when the status page survives it", async () => {
    const result = await runPhase(
      "maintenance",
      BASE,
      probeFor({
        "/en": { status: 503 },
        "/api/ready": { status: 200 },
        "/en/status": { status: 200 },
        "/en/admin": { status: 200 },
      }),
    );
    expect(result.ok).toBe(true);
  });

  it("fails maintenance when the status page is also gated behind it", async () => {
    const result = await runPhase(
      "maintenance",
      BASE,
      probeFor({
        "/en": { status: 503 },
        "/api/ready": { status: 200 },
        // The regression this test exists for: /status returning 503 too.
        "/en/status": { status: 503 },
        "/en/admin": { status: 200 },
      }),
    );
    expect(result.ok).toBe(false);
  });

  it("fails maintenance when admin is locked out too", async () => {
    // Admin must stay reachable or the operator cannot see what is happening
    // while the storefront is down.
    const result = await runPhase(
      "maintenance",
      BASE,
      probeFor({
        "/en": { status: 503 },
        "/api/ready": { status: 200 },
        "/en/status": { status: 200 },
        "/en/admin": { status: 503 },
      }),
    );
    expect(result.ok).toBe(false);
  });

  it("fails maintenance when admin returns 500", async () => {
    // The bug this covers: `!(admin === 503)` treated a 500 admin surface as a
    // pass. A dead admin is a worse drill outcome than a gated one, because the
    // operator is told the escape hatch exists while it does not.
    const result = await runPhase(
      "maintenance",
      BASE,
      probeFor({
        "/en": { status: 503 },
        "/api/ready": { status: 200 },
        "/en/status": { status: 200 },
        "/en/admin": { status: 500 },
      }),
    );
    expect(result.ok).toBe(false);
  });

  it("fails maintenance when admin returns 404", async () => {
    const result = await runPhase(
      "maintenance",
      BASE,
      probeFor({
        "/en": { status: 503 },
        "/api/ready": { status: 200 },
        "/en/status": { status: 200 },
        "/en/admin": { status: 404 },
      }),
    );
    expect(result.ok).toBe(false);
  });

  it("passes recovery only when the storefront serves again", async () => {
    const result = await runPhase(
      "recovery",
      BASE,
      probeFor({ "/en": { status: 200 }, "/api/ready": { status: 200 } }),
    );
    expect(result.ok).toBe(true);
  });

  it("fails recovery when readiness recovers but the storefront does not", async () => {
    const result = await runPhase(
      "recovery",
      BASE,
      probeFor({ "/en": { status: 503 }, "/api/ready": { status: 200 } }),
    );
    expect(result.ok).toBe(false);
  });
});
