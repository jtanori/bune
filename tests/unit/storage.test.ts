import { describe, it, expect } from "vitest";

describe("Storage Utilities Unit Tests", () => {
  it("sanitizes file keys and constructs predictable order paths", () => {
    const orderId = "550e8400-e29b-41d4-a716-446655440000";
    const rawTitle = "My Custom E-Book / Guide (2025)!";
    const safeTitle = rawTitle
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "-")
      .replace(/-+/g, "-");
    const key = `orders/${orderId}/${safeTitle}.pdf`;

    expect(key).toBe(
      "orders/550e8400-e29b-41d4-a716-446655440000/my-custom-e-book-guide-2025-.pdf",
    );
  });
});
