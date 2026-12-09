import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  slots: vi.fn(),
  reserve: vi.fn(),
  cancel: vi.fn(),
  reschedule: vi.fn(),
}));
vi.mock("@/modules/auth/service", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/modules/booking/service", () => ({
  getAvailableSlotsForVariant: mocks.slots,
  reserveSlotForCheckout: mocks.reserve,
  cancelBooking: mocks.cancel,
  rescheduleBooking: mocks.reschedule,
}));

describe("booking action errors", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({ id: "customer", role: "customer" });
  });
  it("never returns database errors from slot, reservation, cancellation or reschedule", async () => {
    vi.resetModules();
    const actions = await import("@/app/actions/booking");
    const secret = "select person@example.com unauthorized";
    for (const mock of [mocks.slots, mocks.reserve, mocks.cancel, mocks.reschedule])
      mock.mockRejectedValue(new Error(secret));
    const form = new FormData();
    form.set("variantId", "variant");
    form.set("start", "2026-12-10");
    form.set("end", "2026-12-11");
    const results = await Promise.all([
      actions.getAvailableBookingSlotsAction("variant", "2026-12-10", "2026-12-11"),
      actions.reserveBookingSlotAction(form),
      actions.customerCancelBookingAction("booking"),
      actions.customerRescheduleBookingAction("booking", "2026-12-10", "2026-12-11"),
    ]);
    expect(results.every((result) => result.success === false)).toBe(true);
    expect(JSON.stringify(results)).not.toContain(secret);
  });
});
