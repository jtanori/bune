import { describe, expect, it } from "vitest";
import { assembleAccountExport, type AccountExportRows } from "@/modules/privacy/export";

const at = (day: number) => new Date(`2026-01-${String(day).padStart(2, "0")}T12:00:00.000Z`);

function rows(): AccountExportRows {
  return {
    user: {
      id: "user-1",
      email: "buyer@example.test",
      role: "customer",
      mfaEnabled: true,
      createdAt: at(1),
      updatedAt: at(2),
    },
    orders: [
      {
        id: "order-1",
        orderNumber: "ORD-1",
        status: "paid",
        currency: "USD",
        subtotalInCents: 9000,
        taxInCents: 500,
        shippingInCents: 0,
        totalInCents: 9500,
        privacyVersion: "privacy-1",
        termsVersion: "terms-1",
        consentAcceptedAt: at(3),
        createdAt: at(3),
        updatedAt: at(3),
      },
    ],
    items: [
      {
        orderId: "order-1",
        productTitle: "Wool hoodie",
        variantName: "M",
        sku: "HOOD-M",
        quantity: 1,
        unitPriceInCents: 9000,
        totalPriceInCents: 9000,
        optionsSnapshot: [
          {
            optionId: "o1",
            optionName: "Color",
            valueType: "string",
            valueLabel: "Black",
            priceDeltaInCents: 0,
          },
        ],
      },
    ],
    addresses: [
      {
        orderId: "order-1",
        type: "shipping",
        fullName: "Buyer Name",
        line1: "1 Main St",
        line2: null,
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
    ],
    payments: [
      {
        orderId: "order-1",
        provider: "stripe",
        status: "paid",
        amountInCents: 9500,
        currency: "USD",
        createdAt: at(3),
      },
    ],
    bookings: [
      {
        bookingNumber: "B-1",
        status: "confirmed",
        scheduledStartAt: at(4),
        scheduledEndAt: at(4),
        durationMinutes: 30,
        meetingProvider: "jitsi",
        meetingUrl: "https://meet.jit.si/room",
        voiceOnlyUrl: null,
        customerName: "Buyer Name",
        customerEmail: "buyer@example.test",
        customerNotes: "Please call",
        cancelReason: null,
        createdAt: at(3),
        updatedAt: at(3),
      },
    ],
    deliverables: [
      {
        id: "del-1",
        orderId: "order-1",
        title: "Guide",
        contentType: "application/pdf",
        fileSize: 1234,
        metadata: { generator: "openai" },
        createdAt: at(5),
      },
      {
        id: "del-skipped",
        orderId: "order-1",
        title: "Skipped (budget)",
        contentType: "application/pdf",
        fileSize: 0,
        metadata: { skipped: true, skipReason: "budget" },
        createdAt: at(5),
      },
    ],
    newsletter: {
      email: "Buyer@Example.test",
      status: "subscribed",
      consentVersion: "newsletter-1",
      subscribedAt: at(2),
      unsubscribedAt: null,
      createdAt: at(2),
    },
  };
}

describe("Unit: account data export", () => {
  it("assembles the profile, snapshots, newsletter state, and consent receipts", () => {
    const bundle = assembleAccountExport(rows(), at(6));

    expect(bundle).toMatchObject({
      version: 1,
      generatedAt: "2026-01-06T12:00:00.000Z",
      profile: { id: "user-1", role: "customer", mfaEnabled: true },
      newsletter: { status: "subscribed", consentVersion: "newsletter-1" },
    });
    expect(bundle.orders).toHaveLength(1);
    expect(bundle.orders[0]).toMatchObject({
      orderNumber: "ORD-1",
      totals: { totalInCents: 9500 },
      items: [{ sku: "HOOD-M", totalPriceInCents: 9000 }],
      addresses: [{ city: "Austin" }],
      payments: [{ provider: "stripe", amountInCents: 9500 }],
    });
    expect(bundle.consentReceipts).toEqual([
      {
        kind: "order",
        reference: "ORD-1",
        privacyVersion: "privacy-1",
        termsVersion: "terms-1",
        acceptedAt: "2026-01-03T12:00:00.000Z",
      },
      {
        kind: "newsletter",
        reference: "Buyer@Example.test",
        consentVersion: "newsletter-1",
      },
    ]);
  });

  it("omits internal/secret fields and skipped deliverables", () => {
    const bundle = assembleAccountExport(rows(), at(6));
    const serialized = JSON.stringify(bundle);

    expect(bundle.deliverables.map((item) => item.id)).toEqual(["del-1"]);
    for (const forbidden of [
      "passwordHash",
      "mfaSecret",
      "storagePath",
      "collaboratorNotes",
      "externalId",
      "payload",
      "skipped",
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("returns a null newsletter block when the address never subscribed", () => {
    const input = rows();
    input.newsletter = null;
    const bundle = assembleAccountExport(input, at(6));

    expect(bundle.newsletter).toBeNull();
    expect(bundle.consentReceipts.every((receipt) => receipt.kind === "order")).toBe(true);
  });

  it("keeps legacy newsletter state but does not claim a legacy receipt", () => {
    const input = rows();
    input.newsletter = { ...input.newsletter!, consentVersion: "legacy" };
    const bundle = assembleAccountExport(input, at(6));

    expect(bundle.newsletter).toMatchObject({ consentVersion: "legacy" });
    expect(bundle.consentReceipts.map((receipt) => receipt.kind)).toEqual(["order"]);
  });
});
