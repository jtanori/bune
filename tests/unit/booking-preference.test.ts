import { describe, expect, it, vi } from "vitest";

// The preference module imports the DB client; the pure resolver needs no
// connection, so keep this unit test isolated from the database.
vi.mock("@/infrastructure/db/client", () => ({ db: {} }));

import { resolveBookingPreference } from "../../src/modules/booking/preference";

describe("per-user booking preference (ISS-216)", () => {
  it("defaults to enabled when there is no profile", () => {
    expect(resolveBookingPreference(null)).toBe(true);
    expect(resolveBookingPreference(undefined)).toBe(true);
  });

  it("reads the existing per-user flag", () => {
    expect(resolveBookingPreference({ isAcceptingBookings: true })).toBe(true);
    expect(resolveBookingPreference({ isAcceptingBookings: false })).toBe(false);
  });
});
