import { DomainError } from "@/infrastructure/errors/domain-error";

const OVERLAP_CONSTRAINT = "bookings_no_overlapping_active_collaborator";
const POSTGRES_EXCLUSION_VIOLATION = "23P01";

/** Map only the booking overlap constraint; never disguise unrelated DB errors. */
export function rethrowBookingOverlap(error: unknown): never {
  let current: unknown = error;

  for (let depth = 0; depth < 4; depth += 1) {
    if (!current || typeof current !== "object") break;
    const candidate = current as {
      code?: unknown;
      constraint?: unknown;
      constraint_name?: unknown;
      cause?: unknown;
    };
    if (
      candidate.code === POSTGRES_EXCLUSION_VIOLATION &&
      (candidate.constraint ?? candidate.constraint_name) === OVERLAP_CONSTRAINT
    ) {
      throw new DomainError("booking_conflict", "Selected time slot is no longer available.");
    }
    if (!("cause" in candidate)) break;
    current = candidate.cause;
  }

  throw error;
}
