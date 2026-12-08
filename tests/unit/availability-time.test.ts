import { describe, expect, it } from "vitest";
import {
  DAY_NAMES,
  formatClockTime,
  parseClockTime,
} from "@/modules/collaborators/availability-time";

/**
 * The collaborator calendar renders a stored `startMinutes` into a time input
 * and the server action parses that value back. These two directions have to
 * agree exactly, because `replaceWeeklyAvailability` deletes the schedule before
 * inserting the new windows: a value the action rejects must be rejected
 * *before* anything is written, and a value the page renders must always parse.
 */
describe("parseClockTime", () => {
  it("accepts the browser time-input format and a hand-typed hour", () => {
    expect(parseClockTime("09:00")).toBe(540);
    expect(parseClockTime("17:30")).toBe(1050);
    expect(parseClockTime("0:00")).toBe(0);
    expect(parseClockTime("9:05")).toBe(545);
    expect(parseClockTime("23:59")).toBe(1439);
  });

  it.each([
    ["24:00", "hour out of range"],
    ["07:60", "minute out of range"],
    ["-1:00", "negative hour"],
    ["7:5", "single-digit minute"],
    ["0700", "no separator"],
    ["9:00am", "meridiem suffix"],
    ["", "empty"],
    ["   ", "whitespace only"],
    ["noon", "free text"],
    ["1:2:3", "extra field"],
    ["9", "hour only"],
  ])("rejects %j (%s)", (value) => {
    expect(parseClockTime(value)).toBeNull();
  });

  it("round-trips every minute of the day through formatClockTime", () => {
    for (let minutes = 0; minutes < 1440; minutes++) {
      expect(parseClockTime(formatClockTime(minutes))).toBe(minutes);
    }
  });

  it("pads to HH:MM, which is what the input requires", () => {
    expect(formatClockTime(0)).toBe("00:00");
    expect(formatClockTime(545)).toBe("09:05");
    expect(formatClockTime(1439)).toBe("23:59");
  });
});

describe("DAY_NAMES", () => {
  it("is Sunday-first so index === dayOfWeek", () => {
    expect(DAY_NAMES[0]).toBe("Sunday");
    expect(DAY_NAMES[6]).toBe("Saturday");
    expect(DAY_NAMES).toHaveLength(7);
  });
});
