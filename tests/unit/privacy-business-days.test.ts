import { describe, expect, it } from "vitest";
import {
  addBusinessDays,
  businessDaysBetween,
  isBusinessDay,
} from "@/modules/privacy/business-days";

/**
 * ARCO deadlines are business-day clocks. The tests pin UTC so the result
 * cannot depend on the machine's timezone.
 */
describe("Unit: privacy business-day arithmetic", () => {
  it("skips weekends", () => {
    // Friday 2026-01-09 + 1 business day -> Monday 2026-01-12.
    const friday = new Date("2026-01-09T15:00:00.000Z");
    const monday = addBusinessDays(friday, 1);
    expect(monday.toISOString()).toBe("2026-01-12T15:00:00.000Z");
  });

  it("counts 20 business days for the response deadline", () => {
    // Monday 2026-01-05 + 20 business days = Monday 2026-02-02.
    const start = new Date("2026-01-05T09:30:00.000Z");
    expect(addBusinessDays(start, 20).toISOString()).toBe("2026-02-02T09:30:00.000Z");
  });

  it("preserves the UTC time of day across a DST boundary", () => {
    const start = new Date("2026-03-05T23:15:00.000Z");
    const result = addBusinessDays(start, 10);
    expect(result.toISOString().slice(11)).toBe("23:15:00.000Z");
  });

  it("treats zero as a no-op and rejects negative/non-integer offsets", () => {
    const start = new Date("2026-01-05T00:00:00.000Z");
    expect(addBusinessDays(start, 0).toISOString()).toBe(start.toISOString());
    expect(() => addBusinessDays(start, -1)).toThrow(RangeError);
    expect(() => addBusinessDays(start, 1.5)).toThrow(RangeError);
  });

  it("recognises weekdays and counts a whole interval", () => {
    expect(isBusinessDay(new Date("2026-01-05T12:00:00.000Z"))).toBe(true);
    expect(isBusinessDay(new Date("2026-01-10T12:00:00.000Z"))).toBe(false);
    expect(
      businessDaysBetween(
        new Date("2026-01-09T12:00:00.000Z"),
        new Date("2026-01-12T12:00:00.000Z"),
      ),
    ).toBe(1);
  });
});
