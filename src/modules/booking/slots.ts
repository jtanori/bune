export interface WeeklyAvailabilityRule {
  collaboratorId: string;
  dayOfWeek: number; // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  startMinutes: number; // e.g. 540 = 09:00 UTC
  endMinutes: number; // e.g. 1020 = 17:00 UTC
}

export interface AvailabilityExceptionRule {
  collaboratorId: string;
  startsAt: Date;
  endsAt: Date;
  type: "blocked" | "open";
}

export interface ExistingBookingSlot {
  collaboratorId: string;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  status: "pending" | "confirmed" | "completed" | "cancelled" | "no_show";
}

export interface TimeSlot {
  start: Date;
  end: Date;
  collaboratorId: string;
}

export function generateDailyTimeSlots(params: {
  date: Date;
  durationMinutes: number;
  bufferMinutes: number;
  rules: WeeklyAvailabilityRule[];
  exceptions: AvailabilityExceptionRule[];
  existingBookings: ExistingBookingSlot[];
}): TimeSlot[] {
  const { date, durationMinutes, bufferMinutes, rules, exceptions, existingBookings } = params;
  const dayOfWeek = date.getUTCDay();
  const slots: TimeSlot[] = [];

  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();

  for (const rule of rules) {
    if (rule.dayOfWeek !== dayOfWeek) continue;

    const stepMinutes = durationMinutes + bufferMinutes;
    let currentMinute = rule.startMinutes;

    while (currentMinute + durationMinutes <= rule.endMinutes) {
      const slotStart = new Date(Date.UTC(year, month, day, Math.floor(currentMinute / 60), currentMinute % 60, 0, 0));
      const slotEnd = new Date(slotStart.getTime() + durationMinutes * 60 * 1000);

      // Check exceptions
      const isBlockedByException = exceptions.some((exc) => {
        if (exc.collaboratorId !== rule.collaboratorId) return false;
        if (exc.type === "blocked") {
          return slotStart < exc.endsAt && slotEnd > exc.startsAt;
        }
        return false;
      });

      if (!isBlockedByException) {
        // Check conflicting active bookings
        const hasCollision = existingBookings.some((b) => {
          if (b.collaboratorId !== rule.collaboratorId) return false;
          if (b.status !== "pending" && b.status !== "confirmed") return false;
          return slotStart < b.scheduledEndAt && slotEnd > b.scheduledStartAt;
        });

        if (!hasCollision) {
          slots.push({
            start: slotStart,
            end: slotEnd,
            collaboratorId: rule.collaboratorId,
          });
        }
      }

      currentMinute += stepMinutes;
    }
  }

  return slots;
}

export function mergeCollaboratorSlots(slots: TimeSlot[]): Array<{ start: Date; end: Date; availableCollaboratorIds: string[] }> {
  const slotMap = new Map<string, { start: Date; end: Date; availableCollaboratorIds: string[] }>();

  for (const slot of slots) {
    const key = `${slot.start.toISOString()}_${slot.end.toISOString()}`;
    const existing = slotMap.get(key);
    if (existing) {
      if (!existing.availableCollaboratorIds.includes(slot.collaboratorId)) {
        existing.availableCollaboratorIds.push(slot.collaboratorId);
      }
    } else {
      slotMap.set(key, {
        start: slot.start,
        end: slot.end,
        availableCollaboratorIds: [slot.collaboratorId],
      });
    }
  }

  return Array.from(slotMap.values()).sort((a, b) => a.start.getTime() - b.start.getTime());
}
