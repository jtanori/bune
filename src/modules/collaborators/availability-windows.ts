import { DAY_NAMES, parseClockTime } from "./availability-time";

/**
 * Turns the seven `day_N_enabled` / `day_N_start` / `day_N_end` form fields into
 * validated weekly windows.
 *
 * Extracted from the server action so the "reject before replacing" rule is
 * testable without a session, a request, or a database: the action's only job
 * left is to call this and refuse to write when `invalidDays` is non-empty.
 *
 * The ordering matters and is the whole point. `replaceWeeklyAvailability`
 * deletes all rows first, so validation must complete over *every* enabled day
 * before that call — a save with one bad day used to drop that day's window and
 * silently replace the rest of the schedule.
 */

export interface WeeklyWindow {
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
  isActive: true;
}

export interface ParsedAvailability {
  windows: WeeklyWindow[];
  /** Human-readable day names that failed validation. Empty means the save is safe. */
  invalidDays: string[];
}

/** Reads from anything with `FormData.get` — the action passes its `FormData`. */
export function parseAvailabilityForm(form: Pick<FormData, "get">): ParsedAvailability {
  const windows: WeeklyWindow[] = [];
  const invalidDays: string[] = [];

  for (let day = 0; day <= 6; day++) {
    if (form.get(`day_${day}_enabled`) !== "on") continue;

    const name = DAY_NAMES[day] ?? `day ${day}`;
    const startMinutes = parseClockTime(String(form.get(`day_${day}_start`) ?? ""));
    const endMinutes = parseClockTime(String(form.get(`day_${day}_end`) ?? ""));

    // Missing, unparseable, out of range, or a zero/backwards window. The last
    // two are almost always typos, and a backwards window books nothing.
    if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
      invalidDays.push(name);
      continue;
    }

    windows.push({ dayOfWeek: day, startMinutes, endMinutes, isActive: true });
  }

  return { windows, invalidDays };
}
