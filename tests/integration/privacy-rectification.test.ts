import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import {
  adminAuditLog,
  bookings,
  orderAddresses,
  orders,
  privacyRequests,
  users,
} from "@/infrastructure/db/schema";
import { applyContactRectification } from "@/modules/privacy/rectification";
import { createPrivacyRequest } from "@/modules/privacy/requests";

const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const adminEmail = `rectify-admin-${suffix}@example.test`;
const collabEmail = `rectify-collab-${suffix}@example.test`;
const subjectEmail = `rectify-subject-${suffix}@example.test`;
const correctedEmail = `corrected-${suffix}@example.test`;

let adminId: string;
let collabId: string;
let guestOrderId: string;
let accountOrderId: string;
let closedOrderId: string;
let bookingId: string;
let orderRequestId: string;
let bookingRequestId: string;
let accessRequestId: string;

beforeAll(async () => {
  const inserted = await db
    .insert(users)
    .values([
      { email: adminEmail, role: "admin" },
      { email: collabEmail, role: "collaborator" },
    ])
    .returning({ id: users.id, email: users.email });
  adminId = inserted.find((row) => row.email === adminEmail)!.id;
  collabId = inserted.find((row) => row.email === collabEmail)!.id;

  const orderRows = await db
    .insert(orders)
    .values([
      {
        orderNumber: `RECT-${suffix}-GUEST`,
        guestEmail: subjectEmail,
        status: "paid",
        subtotalInCents: 1000,
        totalInCents: 1000,
      },
      {
        orderNumber: `RECT-${suffix}-ACCOUNT`,
        userId: adminId,
        status: "paid",
        subtotalInCents: 1000,
        totalInCents: 1000,
      },
      {
        orderNumber: `RECT-${suffix}-CLOSED`,
        guestEmail: subjectEmail,
        status: "delivered",
        subtotalInCents: 1000,
        totalInCents: 1000,
      },
    ])
    .returning({ id: orders.id });
  guestOrderId = orderRows[0]!.id;
  accountOrderId = orderRows[1]!.id;
  closedOrderId = orderRows[2]!.id;

  await db.insert(orderAddresses).values([
    {
      orderId: guestOrderId,
      type: "shipping",
      fullName: "Old Name",
      line1: "1 Old St",
      city: "Old City",
      state: "CA",
      postalCode: "90000",
      country: "US",
    },
    {
      orderId: closedOrderId,
      type: "shipping",
      fullName: "Closed Name",
      line1: "2 Closed St",
      city: "Old City",
      state: "CA",
      postalCode: "90000",
      country: "US",
    },
  ]);

  const [booking] = await db
    .insert(bookings)
    .values({
      bookingNumber: `RECT-${suffix}-B`,
      collaboratorId: collabId,
      customerEmail: subjectEmail,
      customerName: "Old Booking Name",
      scheduledStartAt: new Date("2026-02-01T10:00:00.000Z"),
      scheduledEndAt: new Date("2026-02-01T10:30:00.000Z"),
      status: "confirmed",
    })
    .returning({ id: bookings.id });
  bookingId = booking!.id;

  const orderRequest = await createPrivacyRequest({
    type: "rectification",
    channel: "admin",
    subjectEmail,
    details: "Correct the contact details on the order.",
    userId: null,
    actorUserId: adminId,
  });
  orderRequestId = orderRequest.id;

  const bookingRequest = await createPrivacyRequest({
    type: "rectification",
    channel: "admin",
    subjectEmail,
    details: "Correct the contact details on the booking.",
    userId: null,
    actorUserId: adminId,
  });
  bookingRequestId = bookingRequest.id;

  const accessRequest = await createPrivacyRequest({
    type: "access",
    channel: "admin",
    subjectEmail,
    userId: null,
    actorUserId: adminId,
  });
  accessRequestId = accessRequest.id;
});

afterAll(async () => {
  await db
    .delete(privacyRequests)
    .where(inArray(privacyRequests.id, [orderRequestId, bookingRequestId, accessRequestId]));
  await db.delete(bookings).where(eq(bookings.id, bookingId));
  await db
    .delete(orderAddresses)
    .where(inArray(orderAddresses.orderId, [guestOrderId, closedOrderId]));
  await db.delete(orders).where(inArray(orders.id, [guestOrderId, accountOrderId, closedOrderId]));
  await db
    .delete(adminAuditLog)
    .where(
      and(
        eq(adminAuditLog.actorUserId, adminId),
        inArray(adminAuditLog.action, [
          "privacy.rectification_applied",
          "privacy.contact_rectified",
        ]),
      ),
    );
  await db.delete(users).where(inArray(users.id, [adminId, collabId]));
});

describe("Integration: staff-mediated rectification", () => {
  it("corrects a guest order email and address and links the request", async () => {
    const result = await applyContactRectification({
      requestId: orderRequestId,
      actorUserId: adminId,
      targetType: "order",
      orderNumber: `RECT-${suffix}-GUEST`,
      guestEmail: correctedEmail,
      address: {
        type: "shipping",
        address: {
          fullName: "New Name",
          line1: "9 New St",
          line2: "Unit 2",
          city: "New City",
          state: "TX",
          postalCode: "73301",
          country: "US",
        },
      },
    });

    expect(result.fields).toContain("guest_email");
    expect(result.fields).toContain("address.shipping.fullName");

    const [order] = await db.select().from(orders).where(eq(orders.id, guestOrderId)).limit(1);
    expect(order?.guestEmail).toBe(correctedEmail);
    expect(order?.totalInCents).toBe(1000);

    const [address] = await db
      .select()
      .from(orderAddresses)
      .where(and(eq(orderAddresses.orderId, guestOrderId), eq(orderAddresses.type, "shipping")))
      .limit(1);
    expect(address).toMatchObject({
      fullName: "New Name",
      line1: "9 New St",
      city: "New City",
      state: "TX",
      postalCode: "73301",
    });

    const [request] = await db
      .select()
      .from(privacyRequests)
      .where(eq(privacyRequests.id, orderRequestId))
      .limit(1);
    expect(request).toMatchObject({
      rectificationTargetType: "order",
      rectificationTargetId: guestOrderId,
    });
    expect(request?.rectificationFields).toEqual(result.fields);
    expect(request?.rectifiedAt).toBeInstanceOf(Date);

    const audit = await db
      .select()
      .from(adminAuditLog)
      .where(
        and(
          eq(adminAuditLog.action, "privacy.rectification_applied"),
          eq(adminAuditLog.entityId, orderRequestId),
        ),
      );
    expect(audit).toHaveLength(1);
    // Audit rows carry ids and field keys only; never the values.
    expect(JSON.stringify(audit[0]?.after)).not.toContain(correctedEmail);
    expect(JSON.stringify(audit[0]?.after)).not.toContain("New Name");
    expect(JSON.stringify(audit[0]?.after)).not.toContain("9 New St");
  });

  it("corrects booking contact data", async () => {
    await applyContactRectification({
      requestId: bookingRequestId,
      actorUserId: adminId,
      targetType: "booking",
      bookingNumber: `RECT-${suffix}-B`,
      customerName: "Corrected Booking Name",
      customerEmail: correctedEmail,
    });

    const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    expect(booking).toMatchObject({
      customerName: "Corrected Booking Name",
      customerEmail: correctedEmail,
      status: "confirmed",
    });
  });

  it("rejects closed records, non-rectification requests and account-email changes", async () => {
    await expect(
      applyContactRectification({
        requestId: orderRequestId,
        actorUserId: adminId,
        targetType: "order",
        orderNumber: `RECT-${suffix}-CLOSED`,
        guestEmail: correctedEmail,
      }),
    ).rejects.toMatchObject({ code: "closed_record" });

    await expect(
      applyContactRectification({
        requestId: accessRequestId,
        actorUserId: adminId,
        targetType: "order",
        orderNumber: `RECT-${suffix}-GUEST`,
        guestEmail: correctedEmail,
      }),
    ).rejects.toMatchObject({ code: "invalid_type" });

    await expect(
      applyContactRectification({
        requestId: orderRequestId,
        actorUserId: adminId,
        targetType: "order",
        orderNumber: `RECT-${suffix}-ACCOUNT`,
        guestEmail: correctedEmail,
      }),
    ).rejects.toMatchObject({
      code: "account_email_verification_required",
    });
  });
});
