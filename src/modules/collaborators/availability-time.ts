/**
 * Clock-time parsing for collaborator weekly availability.
 *
 * Kept out of the page and the server action on purpose: the page formats a
 * stored `startMinutes` into an `<input>` value and the action parses that value
 * back. If the two disagree by even one accepted shape, a saved schedule
 * round-trips into something the action rejects — or worse, silently reinterprets.
 *
 * Accepted: `HH:MM` (the browser time input's own format) and `H:MM` (typed by
 * hand). Rejected: anything else, including out-of-range hours/minutes, `24:00`,
 * `7:5`, am/pm suffixes, and empty strings.
 */

/** Minutes since local midnight, or `null` when the value is not a valid clock time. */
export function parseClockTime(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23) return null;
  if (minutes < 0 || minutes > 59) return null;

  return hours * 60 + minutes;
}

/** Inverse of `parseClockTime`: always `HH:MM`, which is what the input expects. */
export function formatClockTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/** Sunday-first, matching `dayOfWeek` in the availability table and `<input name="day_0">`. */
export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
