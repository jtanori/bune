import { describe, expect, it } from "vitest";
import { DomainError } from "@/infrastructure/errors/domain-error";
import { rethrowBookingOverlap } from "@/modules/booking/errors";

describe("booking exclusion conflict mapping", () => {
  it("maps only the active booking overlap constraint to a domain conflict", () => {
    expect(() =>
      rethrowBookingOverlap({
        code: "23P01",
        constraint: "bookings_no_overlapping_active_collaborator",
      }),
    ).toThrow(DomainError);
  });

  it("finds the PostgreSQL driver constraint name through the Drizzle cause", () => {
    expect(() =>
      rethrowBookingOverlap({
        message: "query failed",
        cause: {
          code: "23P01",
          constraint_name: "bookings_no_overlapping_active_collaborator",
        },
      }),
    ).toThrow(DomainError);
  });

  it("preserves unrelated database errors unchanged", () => {
    const original = { code: "23505", constraint: "another_constraint" };
    try {
      rethrowBookingOverlap(original);
      throw new Error("expected the original error to be rethrown");
    } catch (error) {
      expect(error).toBe(original);
    }
  });
});
