import { describe, expect, it } from "vitest";
import { findDeletionBlocker, isActiveAccountDeletionStatus } from "@/modules/privacy/deletion";

const now = new Date("2026-01-10T12:00:00.000Z");

describe("Unit: account deletion blockers", () => {
  it("blocks every live order status", () => {
    for (const status of ["pending_payment", "paid", "processing", "shipped"]) {
      expect(findDeletionBlocker({ orders: [{ status }], bookings: [], now })).toBe("open_order");
    }
  });

  it("allows terminal order states", () => {
    for (const status of ["delivered", "cancelled", "refunded"]) {
      expect(findDeletionBlocker({ orders: [{ status }], bookings: [], now })).toBeNull();
    }
  });

  it("blocks an upcoming or ongoing booking but not a past one", () => {
    expect(
      findDeletionBlocker({
        orders: [],
        bookings: [
          {
            status: "confirmed",
            scheduledStartAt: new Date("2026-01-10T11:30:00.000Z"),
            scheduledEndAt: new Date("2026-01-10T12:00:00.000Z"),
          },
        ],
        now,
      }),
    ).toBe("upcoming_booking");
    expect(
      findDeletionBlocker({
        orders: [],
        bookings: [
          {
            status: "pending",
            scheduledStartAt: new Date("2026-01-11T12:00:00.000Z"),
            scheduledEndAt: new Date("2026-01-11T12:30:00.000Z"),
          },
        ],
        now,
      }),
    ).toBe("upcoming_booking");
    expect(
      findDeletionBlocker({
        orders: [],
        bookings: [
          {
            status: "completed",
            scheduledStartAt: new Date("2026-01-12T12:00:00.000Z"),
            scheduledEndAt: new Date("2026-01-12T12:30:00.000Z"),
          },
        ],
        now,
      }),
    ).toBeNull();
    expect(
      findDeletionBlocker({
        orders: [],
        bookings: [
          {
            status: "confirmed",
            scheduledStartAt: new Date("2026-01-09T12:00:00.000Z"),
            scheduledEndAt: new Date("2026-01-09T12:30:00.000Z"),
          },
        ],
        now,
      }),
    ).toBeNull();
  });

  it("blocks a session that is still in progress after its start time", () => {
    expect(
      findDeletionBlocker({
        orders: [],
        bookings: [
          {
            status: "confirmed",
            scheduledStartAt: new Date("2026-01-10T11:00:00.000Z"),
            scheduledEndAt: new Date("2026-01-10T12:30:00.000Z"),
          },
        ],
        now,
      }),
    ).toBe("upcoming_booking");
  });

  it("treats scheduled, executing, and blocked as active", () => {
    expect(isActiveAccountDeletionStatus("scheduled")).toBe(true);
    expect(isActiveAccountDeletionStatus("executing")).toBe(true);
    expect(isActiveAccountDeletionStatus("blocked")).toBe(true);
    expect(isActiveAccountDeletionStatus("completed")).toBe(false);
    expect(isActiveAccountDeletionStatus("cancelled")).toBe(false);
  });
});
