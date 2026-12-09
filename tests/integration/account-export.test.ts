import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import {
  bookings,
  deliverables,
  newsletterSubscribers,
  orderAddresses,
  orderItems,
  orders,
  payments,
  users,
} from "@/infrastructure/db/schema";
import { createSessionToken } from "@/modules/identity/service";
import { GET as exportGET } from "@/app/api/v1/account/export/route";

const BASE = "http://localhost:3000";
const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const customerEmail = `export-${suffix}@example.test`;
const otherEmail = `export-other-${suffix}@example.test`;

let customerId: string;
let otherId: string;
let collaboratorId: string;
let customerToken: string;
let otherOrderId: string;
let customerOrderId: string;
const orderIds: string[] = [];
const bookingNumbers = [`EXP-${suffix}-1`];

function request(token?: string): NextRequest {
  return new NextRequest(`${BASE}/api/v1/account/export`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

const context = { params: Promise.resolve({}) };

beforeAll(async () => {
  const inserted = await db
    .insert(users)
    .values([
      {
        email: customerEmail,
        role: "customer",
        emailVerifiedAt: new Date("2026-01-04T00:00:00.000Z"),
      },
      { email: otherEmail, role: "customer" },
      { email: `export-collab-${suffix}@example.test`, role: "collaborator" },
    ])
    .returning({ id: users.id, email: users.email });
  customerId = inserted.find((row) => row.email === customerEmail)!.id;
  otherId = inserted.find((row) => row.email === otherEmail)!.id;
  collaboratorId = inserted.find((row) => row.email.startsWith("export-collab"))!.id;
  customerToken = await createSessionToken(customerId);

  const [customerOrder] = await db
    .insert(orders)
    .values({
      orderNumber: `EXP-${suffix}-A`,
      userId: customerId,
      guestEmail: customerEmail,
      status: "paid",
      currency: "USD",
      subtotalInCents: 5000,
      taxInCents: 0,
      shippingInCents: 0,
      totalInCents: 5000,
      privacyVersion: "privacy-v1",
      termsVersion: "terms-v1",
      consentAcceptedAt: new Date("2026-01-02T12:00:00.000Z"),
    })
    .returning({ id: orders.id });
  customerOrderId = customerOrder!.id;
  orderIds.push(customerOrderId);

  const [otherOrder] = await db
    .insert(orders)
    .values({
      orderNumber: `EXP-${suffix}-B`,
      userId: otherId,
      guestEmail: otherEmail,
      status: "paid",
      currency: "USD",
      subtotalInCents: 1000,
      totalInCents: 1000,
    })
    .returning({ id: orders.id });
  otherOrderId = otherOrder!.id;
  orderIds.push(otherOrderId);

  // Historical guest order with the same email: ARCO-only, never in the
  // self-serve bundle (ADR-043 §6).
  const [guestOrder] = await db
    .insert(orders)
    .values({
      orderNumber: `EXP-${suffix}-GUEST`,
      userId: null,
      guestEmail: customerEmail,
      status: "paid",
      currency: "USD",
      subtotalInCents: 700,
      totalInCents: 700,
    })
    .returning({ id: orders.id });
  orderIds.push(guestOrder!.id);

  await db.insert(orderItems).values({
    orderId: customerOrderId,
    productTitle: "Export hoodie",
    variantName: "M",
    sku: `EXP-SKU-${suffix}`,
    unitPriceInCents: 5000,
    quantity: 1,
    totalPriceInCents: 5000,
  });
  await db.insert(orderAddresses).values({
    orderId: customerOrderId,
    type: "shipping",
    fullName: "Export Buyer",
    line1: "1 Main St",
    city: "Austin",
    state: "TX",
    postalCode: "78701",
    country: "US",
  });
  await db.insert(payments).values({
    orderId: customerOrderId,
    provider: "stripe",
    externalId: `pi_export_${suffix}`,
    status: "paid",
    amountInCents: 5000,
    currency: "USD",
    payload: { client_secret: "must-not-export" },
  });

  await db.insert(bookings).values({
    bookingNumber: bookingNumbers[0]!,
    orderId: customerOrderId,
    userId: customerId,
    customerEmail,
    customerName: "Export Buyer",
    collaboratorId,
    scheduledStartAt: new Date("2026-02-01T15:00:00.000Z"),
    scheduledEndAt: new Date("2026-02-01T15:30:00.000Z"),
    status: "confirmed",
    customerNotes: "Online only",
    collaboratorNotes: "internal staff note",
  });

  await db.insert(deliverables).values([
    {
      orderId: customerOrderId,
      userId: customerId,
      title: "Export guide",
      storagePath: `private/${suffix}/guide.pdf`,
      contentType: "application/pdf",
      fileSize: 2048,
      metadata: { generator: "openai" },
    },
    {
      orderId: customerOrderId,
      userId: customerId,
      title: "Skipped (budget)",
      storagePath: `skipped/${suffix}/budget`,
      contentType: "application/pdf",
      fileSize: 0,
      metadata: { skipped: true, skipReason: "budget" },
    },
  ]);

  await db.insert(newsletterSubscribers).values({
    email: customerEmail.toUpperCase(),
    source: "footer",
    status: "subscribed",
    consentVersion: "newsletter-v1",
    subscribedAt: new Date("2026-01-03T12:00:00.000Z"),
  });
});

afterAll(async () => {
  await db.delete(bookings).where(inArray(bookings.bookingNumber, bookingNumbers));
  await db.delete(deliverables).where(eq(deliverables.userId, customerId));
  await db.delete(payments).where(inArray(payments.orderId, orderIds));
  await db.delete(orders).where(inArray(orders.id, orderIds));
  await db
    .delete(newsletterSubscribers)
    .where(eq(newsletterSubscribers.email, customerEmail.toUpperCase()));
  await db.delete(users).where(inArray(users.id, [customerId, otherId, collaboratorId]));
});

describe("Integration: account data export", () => {
  it("returns only the signed-in user's bundle", async () => {
    const response = await exportGET(request(customerToken), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("account-export-");
    expect(response.headers.get("cache-control")).toBe("no-store");

    const body = (await response.json()) as Record<string, unknown>;
    const serialized = JSON.stringify(body);

    expect(body).toMatchObject({
      version: 1,
      profile: { id: customerId, email: customerEmail },
    });
    expect(serialized).toContain(`EXP-${suffix}-A`);
    expect(serialized).not.toContain(`EXP-${suffix}-B`);
    expect(serialized).not.toContain(`EXP-${suffix}-GUEST`);
    expect(serialized).not.toContain(otherEmail);
    expect(serialized).not.toContain("must-not-export");
    expect(serialized).not.toContain("internal staff note");
    expect(serialized).not.toContain("passwordHash");
    expect(serialized).not.toContain(`private/${suffix}/guide.pdf`);
    expect(serialized).not.toContain("Skipped (budget)");
  });

  it("includes order, booking, deliverable, newsletter, and consent data", async () => {
    const response = await exportGET(request(customerToken), context);
    const body = (await response.json()) as {
      orders: Array<{
        orderNumber: string;
        items: unknown[];
        addresses: unknown[];
        payments: unknown[];
      }>;
      bookings: Array<{ bookingNumber: string }>;
      deliverables: Array<{ title: string }>;
      newsletter: { status: string } | null;
      consentReceipts: Array<{ kind: string }>;
    };

    expect(body.orders).toHaveLength(1);
    expect(body.orders[0]).toMatchObject({
      orderNumber: `EXP-${suffix}-A`,
      items: [{ sku: `EXP-SKU-${suffix}` }],
      addresses: [{ city: "Austin" }],
      payments: [{ provider: "stripe", amountInCents: 5000 }],
    });
    expect(body.bookings.map((row) => row.bookingNumber)).toEqual(bookingNumbers);
    expect(body.deliverables.map((row) => row.title)).toEqual(["Export guide"]);
    expect(body.newsletter).toMatchObject({ status: "subscribed" });
    expect(body.consentReceipts.map((receipt) => receipt.kind)).toEqual(["order", "newsletter"]);
  });

  it("omits the newsletter until the address is verified", async () => {
    await db.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, customerId));
    try {
      const response = await exportGET(request(customerToken), context);
      const body = (await response.json()) as {
        newsletter: unknown;
        consentReceipts: Array<{ kind: string }>;
      };
      expect(body.newsletter).toBeNull();
      expect(body.consentReceipts.map((receipt) => receipt.kind)).toEqual(["order"]);
    } finally {
      await db
        .update(users)
        .set({ emailVerifiedAt: new Date("2026-01-04T00:00:00.000Z") })
        .where(eq(users.id, customerId));
    }
  });

  it("requires authentication", async () => {
    const response = await exportGET(request(), context);
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("unauthorized");
  });
});
