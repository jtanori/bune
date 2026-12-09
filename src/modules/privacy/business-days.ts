/**
 * Business-day arithmetic for ARCO deadlines (LFPDPPP).
 *
 * The legal clock is expressed in *business* days, not calendar days. This is a
 * deliberately small UTC-only helper: the due date is stored with a timezone
 * timestamp and the exact hour is an internal detail, while the day count must
 * not drift with the server's local timezone.
 *
 * Holidays are not modelled in v1. The inbox records the computed due date and
 * allows an audited extension, so a holiday that moves a deadline is handled by
 * an operator action rather than a silently wrong clock.
 */

const SATURDAY = 6;
const SUNDAY = 0;

export function isBusinessDay(date: Date): boolean {
  const day = date.getUTCDay();
  return day !== SATURDAY && day !== SUNDAY;
}

/**
 * Adds `days` business days to `from`, preserving the UTC time of day.
 * Weekends are skipped. `days` must be a non-negative integer.
 */
export function addBusinessDays(from: Date, days: number): Date {
  if (!Number.isInteger(days) || days < 0) {
    throw new RangeError("Business-day offset must be a non-negative integer");
  }

  const result = new Date(from.getTime());
  let remaining = days;

  while (remaining > 0) {
    result.setUTCDate(result.getUTCDate() + 1);
    if (isBusinessDay(result)) remaining -= 1;
  }

  return result;
}

/** Counts whole business days between two instants (end exclusive). */
export function businessDaysBetween(from: Date, to: Date): number {
  if (to.getTime() <= from.getTime()) return 0;

  const cursor = new Date(from.getTime());
  let count = 0;
  while (cursor.getTime() < to.getTime()) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (isBusinessDay(cursor) && cursor.getTime() <= to.getTime()) count += 1;
  }
  return count;
}
