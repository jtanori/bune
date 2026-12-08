import { describe, expect, it } from "vitest";
import { parseAvailabilityForm } from "@/modules/collaborators/availability-windows";

/**
 * `parseAvailabilityForm` is the guard that stands between the calendar form and
 * `replaceWeeklyAvailability`, which DELETEs a collaborator's whole schedule
 * before inserting. These tests exist because the previous code dropped a day
 * whose window failed to parse and then went on to replace the schedule anyway:
 * one typo silently deleted that day's availability.
 */

/** Minimal FormData stand-in: `parseAvailabilityForm` only needs `get`. */
function form(entries: Record<string, string>): Pick<FormData, "get"> {
  return { get: (name: string) => entries[name] ?? null };
}

describe("parseAvailabilityForm", () => {
  it("returns nothing and validates cleanly when no day is enabled", () => {
    const { windows, invalidDays } = parseAvailabilityForm(form({}));
    expect(windows).toEqual([]);
    expect(invalidDays).toEqual([]);
  });

  it("accepts a normal Monday–Friday schedule", () => {
    const { windows, invalidDays } = parseAvailabilityForm(
      form({
        day_1_enabled: "on",
        day_1_start: "09:00",
        day_1_end: "17:00",
        day_2_enabled: "on",
        day_2_start: "09:00",
        day_2_end: "17:00",
      }),
    );
    expect(invalidDays).toEqual([]);
    expect(windows).toEqual([
      { dayOfWeek: 1, startMinutes: 540, endMinutes: 1020, isActive: true },
      { dayOfWeek: 2, startMinutes: 540, endMinutes: 1020, isActive: true },
    ]);
  });

  it.each([
    ["not a time", "17:00", "Monday"],
    ["09:00", "25:00", "Monday"],
    ["09:00", "", "Monday"],
    ["17:00", "09:00", "Monday"],
    ["09:00", "09:00", "Monday"],
  ])("flags an enabled day whose window is %j–%j", (start, end) => {
    const { windows, invalidDays } = parseAvailabilityForm(
      form({ day_1_enabled: "on", day_1_start: start, day_1_end: end }),
    );
    expect(invalidDays).toEqual(["Monday"]);
    // The bad day is never emitted as a window: it must not reach the service.
    expect(windows).toEqual([]);
  });

  it("reports EVERY bad day, not just the first", () => {
    // The action refuses the whole save when this list is non-empty, so a partial
    // list would let an operator fix one day and lose another on the retry.
    const { invalidDays } = parseAvailabilityForm(
      form({
        day_0_enabled: "on",
        day_0_start: "nope",
        day_0_end: "17:00",
        day_3_enabled: "on",
        day_3_start: "09:00",
        day_3_end: "08:00",
      }),
    );
    expect(invalidDays).toEqual(["Sunday", "Wednesday"]);
  });

  it("ignores the values of a day that is not enabled", () => {
    // An unchecked day keeps whatever is in its inputs; that must not block the
    // save or resurrect a window the operator turned off.
    const { windows, invalidDays } = parseAvailabilityForm(
      form({
        day_1_enabled: "on",
        day_1_start: "09:00",
        day_1_end: "17:00",
        day_6_enabled: "",
        day_6_start: "garbage",
        day_6_end: "garbage",
      }),
    );
    expect(invalidDays).toEqual([]);
    expect(windows.map((w) => w.dayOfWeek)).toEqual([1]);
  });

  it("keeps a valid day even when another day is invalid (the save is still refused)", () => {
    // The parse is total: it reports both the good windows and the bad days, and
    // the caller decides. Validation and mutation are separate steps on purpose.
    const { windows, invalidDays } = parseAvailabilityForm(
      form({
        day_1_enabled: "on",
        day_1_start: "09:00",
        day_1_end: "17:00",
        day_2_enabled: "on",
        day_2_start: "bad",
        day_2_end: "17:00",
      }),
    );
    expect(windows).toHaveLength(1);
    expect(invalidDays).toEqual(["Tuesday"]);
  });
});
