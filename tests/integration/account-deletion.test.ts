import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq, inArray, like } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import {
  accountDeletionRequests,
  adminAuditLog,
  bookings,
  deliverables,
  newsletterSubscribers,
  orderAddresses,
  orders,
  payments,
  rateLimitBuckets,
  users,
} from "@/infrastructure/db/schema";
import { createSessionToken } from "@/modules/identity/service";
import { hashPasswordScrypt } from "@/modules/identity/auth-session";
import {
  AccountDeletionError,
  cancelAccountDeletion,
  executeAccountDeletion,
  getActiveAccountDeletion,
  requestAccountDeletion,
  verifyDeletionReauthentication,
  type AccountDeletionStorage,
} from "@/modules/privacy/deletion";
import {
  DELETE as deletionDELETE,
  GET as deletionGET,
  POST as deletionPOST,
} from "@/app/api/v1/account/deletion/route";

const BASE = "http://localhost:3000";
const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const cleanEmail = `delete-clean-${suffix}@example.test`;
const blockedEmail = `delete-blocked-${suffix}@example.test`;
const staffEmail = `delete-staff-${suffix}@example.test`;
const collabEmail = `delete-collab-${suffix}@example.test`;
const password = "CorrectPass123!";
const NOW = new Date("2026-01-05T09:00:00.000Z");

let cleanId: string;
let blockedId: string;
let staffId: string;
let collabId: string;
let cleanToken: string;
let cleanOrderId: string;
let blockedOrderId: string;
const bookingNumbers = [`DEL-${suffix}-1`];
const requestIds: string[] = [];
const deletedFiles: string[] = [];
const storage: AccountDeletionStorage = {
  deleteFile: async (key) => {
    deletedFiles.push(key);
  },
};
let rateLimitIdsBefore = new Set<string>();
let executedRequestId: string | null = null;

function request(path: string, options: { method?: string; token?: string; body?: unknown } = {}) {
  return new NextRequest(`${BASE}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

const context = { params: Promise.resolve({}) };

beforeAll(async () => {
  const inserted = await db
    .insert(users)
    .values([
      {
        email: cleanEmail,
        role: "customer",
        passwordHash: hashPasswordScrypt(password),
      },
      { email: blockedEmail, role: "customer" },
      { email: staffEmail, role: "admin" },
      { email: collabEmail, role: "collaborator" },
    ])
    .returning({ id: users.id, email: users.email });
  cleanId = inserted.find((row) => row.email === cleanEmail)!.id;
  blockedId = inserted.find((row) => row.email === blockedEmail)!.id;
  staffId = inserted.find((row) => row.email === staffEmail)!.id;
  collabId = inserted.find((row) => row.email === collabEmail)!.id;
  cleanToken = await createSessionToken(cleanId);

  const [cleanOrder] = await db
    .insert(orders)
    .values({
      orderNumber: `DEL-${suffix}-CLEAN`,
      userId: cleanId,
      guestEmail: cleanEmail,
      status: "delivered",
      currency: "USD",
      subtotalInCents: 5000,
      taxInCents: 0,
      shippingInCents: 0,
      totalInCents: 5000,
      metadata: { note: "customer asked for a gift wrap" },
    })
    .returning({ id: orders.id });
  cleanOrderId = cleanOrder!.id;

  const [blockedOrder] = await db
    .insert(orders)
    .values({
      orderNumber: `DEL-${suffix}-BLOCKED`,
      userId: blockedId,
      guestEmail: blockedEmail,
      status: "paid",
      currency: "USD",
      subtotalInCents: 1000,
      totalInCents: 1000,
    })
    .returning({ id: orders.id });
  blockedOrderId = blockedOrder!.id;

  await db.insert(orderAddresses).values({
    orderId: cleanOrderId,
    type: "shipping",
    fullName: "Clean Buyer",
    line1: "1 Main St",
    city: "Austin",
    state: "TX",
    postalCode: "78701",
    country: "US",
  });
  await db.insert(payments).values({
    orderId: cleanOrderId,
    provider: "stripe",
    externalId: `pi_delete_${suffix}`,
    status: "paid",
    amountInCents: 5000,
    currency: "USD",
    payload: { cardholder: "Clean Buyer", last4: "4242" },
  });

  await db.insert(bookings).values({
    bookingNumber: bookingNumbers[0]!,
    orderId: cleanOrderId,
    userId: cleanId,
    customerEmail: cleanEmail,
    customerName: "Clean Buyer",
    collaboratorId: collabId,
    scheduledStartAt: new Date("2025-12-01T15:00:00.000Z"),
    scheduledEndAt: new Date("2025-12-01T15:30:00.000Z"),
    status: "completed",
    customerNotes: "Please call me",
    collaboratorNotes: "internal note",
    meetingUrl: "https://meet.example/room",
  });

  await db.insert(deliverables).values({
    orderId: cleanOrderId,
    userId: cleanId,
    title: "Private guide",
    storagePath: `private/${suffix}/guide.pdf`,
    contentType: "application/pdf",
    fileSize: 2048,
    metadata: { generator: "openai" },
  });

  await db.insert(newsletterSubscribers).values({
    email: cleanEmail.toUpperCase(),
    source: "footer",
    status: "subscribed",
    consentVersion: "newsletter-v1",
    subscribedAt: new Date("2025-11-01T12:00:00.000Z"),
  });

  const existingBuckets = await db
    .select({ id: rateLimitBuckets.id })
    .from(rateLimitBuckets)
    .where(like(rateLimitBuckets.key, "account_deletion:%"));
  rateLimitIdsBefore = new Set(existingBuckets.map((row) => row.id));
});

afterAll(async () => {
  if (requestIds.length > 0) {
    // Audit rows are append-only by trigger; leave them as history. The user
    // delete below nulls the actor through the permitted nested FK action.
    await db.delete(accountDeletionRequests).where(inArray(accountDeletionRequests.id, requestIds));
  }
  await db.delete(bookings).where(eq(bookings.userId, cleanId));
  await db
    .delete(deliverables)
    .where(inArray(deliverables.orderId, [cleanOrderId, blockedOrderId]));
  await db.delete(payments).where(inArray(payments.orderId, [cleanOrderId, blockedOrderId]));
  await db
    .delete(orderAddresses)
    .where(inArray(orderAddresses.orderId, [cleanOrderId, blockedOrderId]));
  await db.delete(orders).where(inArray(orders.id, [cleanOrderId, blockedOrderId]));
  await db
    .delete(newsletterSubscribers)
    .where(eq(newsletterSubscribers.email, cleanEmail.toUpperCase()));

  const buckets = await db
    .select({ id: rateLimitBuckets.id })
    .from(rateLimitBuckets)
    .where(like(rateLimitBuckets.key, "account_deletion:%"));
  const created = buckets.filter((row) => !rateLimitIdsBefore.has(row.id)).map((row) => row.id);
  if (created.length > 0) {
    await db.delete(rateLimitBuckets).where(inArray(rateLimitBuckets.id, created));
  }

  await db.delete(users).where(inArray(users.id, [cleanId, blockedId, staffId, collabId]));
});

describe("Integration: account deletion lifecycle", () => {
  it("blocks deletion while an order is open and does not create a request", async () => {
    await expect(
      requestAccountDeletion({
        userId: blockedId,
        confirmation: "DELETE",
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "blocked", blocker: "open_order" });

    expect(await getActiveAccountDeletion(blockedId)).toBeNull();
  });

  it("rejects staff accounts", async () => {
    await expect(
      requestAccountDeletion({ userId: staffId, confirmation: "DELETE", now: NOW }),
    ).rejects.toMatchObject({ code: "staff_account" });
  });

  it("requires the typed confirmation and password re-authentication", async () => {
    await expect(
      requestAccountDeletion({ userId: cleanId, confirmation: "delete me", now: NOW }),
    ).rejects.toMatchObject({ code: "confirmation_required" });

    await expect(
      requestAccountDeletion({ userId: cleanId, confirmation: "delete", now: NOW }),
    ).rejects.toMatchObject({ code: "confirmation_required" });

    await expect(
      verifyDeletionReauthentication({ userId: cleanId, password: "wrong-password" }),
    ).rejects.toBeInstanceOf(AccountDeletionError);

    await expect(
      verifyDeletionReauthentication({ userId: cleanId, password }),
    ).resolves.toBeUndefined();
  });

  it("schedules, exposes through the API, rejects duplicates, and cancels", async () => {
    const created = await requestAccountDeletion({
      userId: cleanId,
      confirmation: "DELETE",
      now: NOW,
    });
    requestIds.push(created.id);
    expect(created.status).toBe("scheduled");
    expect(created.scheduledFor.toISOString()).toBe("2026-02-04T09:00:00.000Z");

    const response = await deletionGET(
      request("/api/v1/account/deletion", { token: cleanToken }),
      context,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { id: string; status: string } };
    expect(body.data).toMatchObject({ id: created.id, status: "scheduled" });

    const wrongPassword = await deletionPOST(
      request("/api/v1/account/deletion", {
        method: "POST",
        token: cleanToken,
        body: { password: "wrong-password", confirmation: "DELETE" },
      }),
      context,
    );
    expect(wrongPassword.status).toBe(403);

    await expect(
      requestAccountDeletion({ userId: cleanId, confirmation: "DELETE", now: NOW }),
    ).rejects.toMatchObject({ code: "already_scheduled" });

    const cancelledResponse = await deletionDELETE(
      request("/api/v1/account/deletion", { method: "DELETE", token: cleanToken }),
      context,
    );
    expect(cancelledResponse.status).toBe(200);
    expect(await getActiveAccountDeletion(cleanId)).toBeNull();

    const audit = await db
      .select({ action: adminAuditLog.action })
      .from(adminAuditLog)
      .where(eq(adminAuditLog.entityId, created.id));
    expect(audit.map((row) => row.action)).toEqual(
      expect.arrayContaining(["privacy.deletion_requested", "privacy.deletion_cancelled"]),
    );
  });

  it("does not execute before the grace period", async () => {
    const created = await requestAccountDeletion({
      userId: cleanId,
      confirmation: "DELETE",
      now: NOW,
    });
    requestIds.push(created.id);

    const result = await executeAccountDeletion({ requestId: created.id, now: NOW, storage });
    expect(result.status).toBe("not_due");
  });

  it("anonymizes after the grace period while preserving financial records and files", async () => {
    let active = await getActiveAccountDeletion(cleanId);
    if (!active) {
      active = await requestAccountDeletion({ userId: cleanId, confirmation: "DELETE", now: NOW });
      requestIds.push(active.id);
    }
    executedRequestId = active.id;

    const result = await executeAccountDeletion({
      requestId: active.id,
      now: new Date("2026-02-10T09:00:00.000Z"),
      storage,
    });
    expect(result).toEqual({
      status: "completed",
      counts: { orders: 1, bookings: 1, deliverables: 1, newsletterUnsubscribed: true },
    });
    expect(deletedFiles).toEqual([`private/${suffix}/guide.pdf`]);

    const [user] = await db.select().from(users).where(eq(users.id, cleanId)).limit(1);
    expect(user).toMatchObject({
      email: `deleted+${cleanId}@invalid`,
      passwordHash: null,
      mfaSecret: null,
      mfaEnabled: false,
      isActive: false,
    });

    const [order] = await db.select().from(orders).where(eq(orders.id, cleanOrderId)).limit(1);
    expect(order).toMatchObject({
      totalInCents: 5000,
      subtotalInCents: 5000,
      guestEmail: null,
      metadata: {},
    });

    const [address] = await db
      .select()
      .from(orderAddresses)
      .where(eq(orderAddresses.orderId, cleanOrderId))
      .limit(1);
    expect(address).toMatchObject({
      fullName: "Deleted customer",
      line1: "REDACTED",
      city: "REDACTED",
      state: "REDACTED",
      postalCode: "00000",
      country: "US",
    });

    const [payment] = await db
      .select()
      .from(payments)
      .where(eq(payments.orderId, cleanOrderId))
      .limit(1);
    expect(payment).toMatchObject({ amountInCents: 5000, payload: {} });

    const [booking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.bookingNumber, bookingNumbers[0]!))
      .limit(1);
    expect(booking).toMatchObject({
      customerName: null,
      customerEmail: null,
      customerNotes: null,
      collaboratorNotes: null,
      meetingUrl: null,
      status: "completed",
    });

    const [deliverable] = await db
      .select()
      .from(deliverables)
      .where(eq(deliverables.orderId, cleanOrderId))
      .limit(1);
    expect(deliverable).toMatchObject({ userId: null, metadata: { anonymized: true } });

    const [newsletter] = await db
      .select()
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.email, cleanEmail.toUpperCase()))
      .limit(1);
    expect(newsletter?.status).toBe("unsubscribed");

    const [requestRow] = await db
      .select()
      .from(accountDeletionRequests)
      .where(eq(accountDeletionRequests.id, active.id))
      .limit(1);
    expect(requestRow?.status).toBe("completed");
    expect(requestRow?.completedAt).toBeInstanceOf(Date);

    const audit = await db
      .select({ action: adminAuditLog.action })
      .from(adminAuditLog)
      .where(eq(adminAuditLog.entityId, active.id));
    expect(audit.map((row) => row.action)).toContain("privacy.account_anonymized");
  });

  it("is idempotent after completion", async () => {
    const requestId = executedRequestId ?? requestIds[requestIds.length - 1];
    expect(requestId).toBeTruthy();
    deletedFiles.length = 0;
    const result = await executeAccountDeletion({
      requestId: requestId!,
      now: new Date("2026-02-11T09:00:00.000Z"),
      storage,
    });
    expect(result.status).toBe("completed");
    expect(deletedFiles).toEqual([]);
  });
});
