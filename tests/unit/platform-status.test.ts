/**
 * Unit: platform status probing (ISS-164).
 *
 * The status page is read during an incident and believed. So the interesting
 * cases are not "database up → green"; they are the ones where a naive probe
 * would calm the reader down at the worst moment:
 *
 * - DB unreachable → `outage`, and `overall` says so.
 * - Mailpit selected in production → **degraded**, not green. Every message is
 *   accepted and none are delivered, which is an outage a previous version of
 *   this repo would have called healthy (G-S04).
 * - A hung dependency → `outage` on a timeout rather than a page that never
 *   finishes rendering.
 * - Optional integrations absent → not an incident.
 */

import { describe, expect, it, vi } from "vitest";
import {
  PROBE_TIMEOUT_MS,
  probeStatus,
  STATUS_COMPONENTS,
  type HealthProbes,
} from "../../src/modules/status/health";

const now = () => Date.parse("2026-12-09T12:00:00.000Z");

function healthyProbes(overrides: Partial<HealthProbes> = {}): HealthProbes {
  return {
    database: async () => {},
    email: () => ({ blocked: false, transport: "resend" }),
    storage: () => true,
    now,
    ...overrides,
  };
}

describe("Unit: status probe (ISS-164)", () => {
  it("reports every component in a fixed order so the page does not shuffle", async () => {
    const status = await probeStatus(healthyProbes());
    expect(status.components.map((component) => component.name)).toEqual([...STATUS_COMPONENTS]);
    expect(status.checkedAt).toBe("2026-12-09T12:00:00.000Z");
  });

  it("is ok when every dependency answers", async () => {
    const status = await probeStatus(healthyProbes());
    expect(status.overall).toBe("ok");
    expect(status.components.every((component) => component.state !== "outage")).toBe(true);
  });

  it("calls an unreachable database an outage", async () => {
    const status = await probeStatus(
      healthyProbes({
        database: async () => {
          throw new Error("ECONNREFUSED 10.0.0.1:5432");
        },
      }),
    );
    const database = status.components.find((component) => component.name === "database");
    expect(database?.state).toBe("outage");
    expect(status.overall).toBe("outage");
  });

  it("does not leak the connection string into the detail", async () => {
    // The thrown message is the most tempting thing to surface, and it is the
    // one thing that can carry a password into a public page.
    const status = await probeStatus(
      healthyProbes({
        database: async () => {
          throw new Error("postgres://user:hunter2@db.internal:5432/prod refused");
        },
      }),
    );
    const rendered = JSON.stringify(status);
    expect(rendered).not.toContain("hunter2");
    expect(rendered).not.toContain("db.internal");
  });

  it("treats a hung database as an outage instead of hanging the page", async () => {
    const status = await probeStatus(
      healthyProbes({
        // Never resolves: the real failure mode when a pool is exhausted.
        database: () => new Promise<void>(() => {}),
      }),
      { timeoutMs: 20 },
    );
    expect(status.components.find((component) => component.name === "database")?.state).toBe(
      "outage",
    );
    expect(status.overall).toBe("outage");
  });

  it("has a bounded default timeout so the page cannot wait forever", () => {
    expect(PROBE_TIMEOUT_MS).toBeGreaterThan(0);
    expect(PROBE_TIMEOUT_MS).toBeLessThanOrEqual(10_000);
  });

  it("marks mail captured by Mailpit in production as degraded, not healthy", async () => {
    const status = await probeStatus(
      healthyProbes({
        email: () => ({
          blocked: true,
          transport: "mailpit",
          detail: "Mailpit is not allowed in production.",
        }),
      }),
    );
    const email = status.components.find((component) => component.name === "email");
    expect(email?.state).toBe("degraded");
    // A degraded dependency is visible but must not read as a full outage: the
    // storefront still takes orders.
    expect(status.overall).toBe("degraded");
  });

  it("marks Mailpit degraded even when the release gate permits it", async () => {
    // The staging escape hatch (EMAIL_ALLOW_MAILPIT_IN_PRODUCTION) returns
    // `blocked: false` on purpose, so keying only on `blocked` painted a staging
    // deployment green on a production status page. Mailpit captures mail; it
    // never delivers to a customer, so the page must say so either way.
    const status = await probeStatus(
      healthyProbes({
        email: () => ({
          blocked: false,
          transport: "mailpit",
          detail: "mail is captured, not delivered (staging escape hatch)",
        }),
      }),
    );
    const email = status.components.find((component) => component.name === "email");
    expect(email?.state).toBe("degraded");
    expect(email?.detail).toMatch(/captured, not delivered/i);
  });

  it("does not treat an unconfigured optional integration as a problem", async () => {
    const status = await probeStatus(
      healthyProbes({ storage: () => false, email: () => ({ blocked: false, transport: null }) }),
    );
    expect(status.components.find((component) => component.name === "storage")?.state).toBe(
      "not_configured",
    );
    expect(status.components.find((component) => component.name === "email")?.state).toBe(
      "not_configured",
    );
    expect(status.overall).toBe("ok");
  });

  it("says the application answered, because rendering this page proves it", async () => {
    const status = await probeStatus(healthyProbes());
    expect(status.components[0]).toMatchObject({ name: "application", state: "operational" });
  });

  it("does not write to object storage to prove it works", async () => {
    // A status page that mutates state to answer a question is a liability.
    const storage = vi.fn(() => true);
    const status = await probeStatus(healthyProbes({ storage }));
    expect(storage).toHaveBeenCalledTimes(1);
    expect(status.components.find((component) => component.name === "storage")?.detail).toMatch(
      /not exercised/i,
    );
  });
});
