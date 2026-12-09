/**
 * Unit: the status route's database-free path (ISS-164).
 *
 * The status page exists to answer while the database does not. Two things have
 * to hold for that to be true, and neither is visible from the page itself:
 *
 *  1. `/status` is recognised as the database-free route, in both locales and
 *     with a trailing slash. The middleware stamps a header from this predicate,
 *     and the layout only skips its session/legal reads when it sees that header.
 *  2. Nothing else is recognised. If a typo widened the predicate, every page
 *     would quietly render a signed-out header.
 *
 * Measured before the bypass: `/en/status` took 10.2s with the database frozen,
 * because the layout's three reads each waited out the pool's 10s
 * `connect_timeout`, and never answered at all for a visitor with a session
 * cookie. The 2s figure from the original drill was an artifact of a warm
 * `unstable_cache`.
 */

import { describe, expect, it } from "vitest";
import { isDatabaseFreeStatusPath, isMaintenanceBypassedPath } from "@/config/maintenance";

describe("Unit: database-free status path (ISS-164)", () => {
  it("recognises the status route in both locales", () => {
    expect(isDatabaseFreeStatusPath("/status")).toBe(true);
    expect(isDatabaseFreeStatusPath("/en/status")).toBe(true);
    expect(isDatabaseFreeStatusPath("/es-MX/status")).toBe(true);
  });

  it("tolerates trailing slashes and query strings", () => {
    expect(isDatabaseFreeStatusPath("/en/status/")).toBe(true);
    expect(isDatabaseFreeStatusPath("/status/?utm=email")).toBe(true);
  });

  it("does not match other routes", () => {
    for (const path of ["/", "/en", "/en/account", "/en/status-page", "/en/admin/status"]) {
      expect(isDatabaseFreeStatusPath(path), path).toBe(false);
    }
  });

  it("stays consistent with the maintenance bypass list", () => {
    // Both exist because a status page that is down during an outage is not a
    // status page; drift between them would reintroduce the bug they fixed.
    for (const path of ["/en/status", "/es-MX/status"]) {
      expect(isMaintenanceBypassedPath(path), path).toBe(true);
      expect(isDatabaseFreeStatusPath(path), path).toBe(true);
    }
  });
});
