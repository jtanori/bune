import { describe, it, expect } from "vitest";
import { renderOrderConfirmationEmail } from "../../src/modules/email/templates/order-confirmation";

describe("Email Template Unit Tests", () => {
  it("renders order confirmation receipt HTML and plaintext accurately", () => {
    const rendered = renderOrderConfirmationEmail({
      orderNumber: "ORD-TEST-001",
      customerEmail: "user@example.com",
      currency: "USD",
      subtotalInCents: 5900,
      shippingInCents: 500,
      taxInCents: 944,
      totalInCents: 7344,
      items: [
        {
          productTitle: "Classic Commerce Hoodie",
          variantName: "Medium / Black",
          quantity: 1,
          unitPriceInCents: 5900,
          totalPriceInCents: 5900,
        },
      ],
      shippingAddress: {
        fullName: "Jane Doe",
        line1: "123 Market St",
        city: "San Francisco",
        state: "CA",
        postalCode: "94105",
        country: "US",
      },
    });

    expect(rendered.subject).toContain("ORD-TEST-001");
    expect(rendered.html).toContain("ORD-TEST-001");
    expect(rendered.html).toContain("Classic Commerce Hoodie");
    expect(rendered.html).toContain("$59.00");
    expect(rendered.html).toContain("$73.44");
    expect(rendered.text).toContain("Total: $73.44");
  });
});
