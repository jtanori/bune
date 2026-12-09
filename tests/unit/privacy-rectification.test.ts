import { describe, expect, it } from "vitest";
import {
  isRectifiableBookingStatus,
  isRectifiableOrderStatus,
} from "@/modules/privacy/rectification";

describe("Unit: rectification open-record policy", () => {
  it("allows corrections only on open order states", () => {
    for (const status of ["pending_payment", "paid", "processing", "shipped"]) {
      expect(isRectifiableOrderStatus(status)).toBe(true);
    }
    for (const status of ["delivered", "cancelled", "refunded", "unknown"]) {
      expect(isRectifiableOrderStatus(status)).toBe(false);
    }
  });

  it("allows corrections only on open booking states", () => {
    expect(isRectifiableBookingStatus("pending")).toBe(true);
    expect(isRectifiableBookingStatus("confirmed")).toBe(true);
    for (const status of ["completed", "cancelled", "no_show", "unknown"]) {
      expect(isRectifiableBookingStatus(status)).toBe(false);
    }
  });
});
