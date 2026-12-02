import { describe, it, expect } from "vitest";
import { generateDailyTimeSlots, mergeCollaboratorSlots } from "../../src/modules/booking/slots";

describe("Booking Slots Engine (Weekly Recurrence)", () => {
  it("generates slots within weekly recurring window", () => {
    // 2026-06-01 is a Monday (dayOfWeek = 1)
    const monday = new Date("2026-06-01T00:00:00.000Z");

    const rules = [
      {
        collaboratorId: "user-collab-1",
        dayOfWeek: 1,
        startMinutes: 540, // 09:00 UTC
        endMinutes: 660, // 11:00 UTC
      },
    ];

    const slots = generateDailyTimeSlots({
      date: monday,
      durationMinutes: 30,
      bufferMinutes: 0,
      rules,
      exceptions: [],
      existingBookings: [],
    });

    expect(slots).toHaveLength(4); // 09:00, 09:30, 10:00, 10:30
    expect(slots[0]?.start.toISOString()).toBe("2026-06-01T09:00:00.000Z");
    expect(slots[3]?.end.toISOString()).toBe("2026-06-01T11:00:00.000Z");
  });

  it("filters out slots that collide with confirmed bookings", () => {
    const monday = new Date("2026-06-01T00:00:00.000Z");

    const rules = [
      {
        collaboratorId: "user-collab-1",
        dayOfWeek: 1,
        startMinutes: 540, // 09:00
        endMinutes: 660, // 11:00
      },
    ];

    const existingBookings = [
      {
        collaboratorId: "user-collab-1",
        scheduledStartAt: new Date("2026-06-01T09:30:00.000Z"),
        scheduledEndAt: new Date("2026-06-01T10:00:00.000Z"),
        status: "confirmed" as const,
      },
    ];

    const slots = generateDailyTimeSlots({
      date: monday,
      durationMinutes: 30,
      bufferMinutes: 0,
      rules,
      exceptions: [],
      existingBookings,
    });

    expect(slots).toHaveLength(3);
    expect(slots.some((s) => s.start.toISOString() === "2026-06-01T09:30:00.000Z")).toBe(false);
  });
});
