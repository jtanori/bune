import { describe, it, expect } from "vitest";
import { validateBookingStatusTransition } from "../../src/modules/booking/state-machine";

describe("Booking State Machine", () => {
  it("permits customer cancellation prior to 24h cutoff", () => {
    const scheduled = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48h in future
    const res = validateBookingStatusTransition("confirmed", "cancelled", {
      role: "customer",
      scheduledStartAt: scheduled,
    });
    expect(res.allowed).toBe(true);
  });

  it("denies customer cancellation within 24h of start", () => {
    const scheduled = new Date(Date.now() + 12 * 60 * 60 * 1000); // 12h in future
    const res = validateBookingStatusTransition("confirmed", "cancelled", {
      role: "customer",
      scheduledStartAt: scheduled,
    });
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain("24 hours");
  });

  it("permits collaborator no-show only after 10-minute grace period", () => {
    const pastStart = new Date(Date.now() - 15 * 60 * 1000); // 15 mins ago
    const res = validateBookingStatusTransition("confirmed", "no_show", {
      role: "collaborator",
      scheduledStartAt: pastStart,
    });
    expect(res.allowed).toBe(true);
  });
});
