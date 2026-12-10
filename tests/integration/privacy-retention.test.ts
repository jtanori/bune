import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import {
  accountDeletionRequests,
  adminAuditLog,
  bookings,
  contactMessages,
  deliverables,
  emailVerificationTokens,
  jobs,
  orderAddresses,
  orders,
  payments,
  privacyLegalHolds,
  privacyRequests,
  processedWebhookEvents,
  rateLimitBuckets,
  sessions,
  users,
} from "@/infrastructure/db/schema";
import { runRetention, type RetentionRunResult } from "@/modules/privacy/retention";

const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const email = `retention-${suffix}@example.test`;
const collabEmail = `retention-collab-${suffix}@example.test`;
const NOW = new Date("2026-01-01T00:00:00.000Z");
const OLD = new Date("2019-01-01T00:00:00.000Z");
const OLD_3Y = new Date("2022-06-01T00:00:00.000Z");
const OLD_JOB = new Date("2025-06-01T00:00:00.000Z");
const OLD_SESSION = new Date("2025-10-01T00:00:00.000Z");

let userId: string;
let collabId: string;
let oldOrderId: string;
let heldOrderId: string;
let bookingId: string;
let contactId: string;
let heldContactId: string;
let claimedContactId: string;
let deliverableId: string;
let requestId: string;
let deletionRequestId: string;
let webhookId: string;
let oldAuditId: string;
const jobId = randomUUID();
const sessionId = randomUUID();
const tokenId = randomUUID();
const holdIds: string[] = [];
const deletedFiles: string[] = [];
const storage = { deleteFile: async (path: string) => void deletedFiles.push(path) };

function tables(result: RetentionRunResult) {
  return result.tables;
}

beforeAll(async () => {
  const inserted = await db
    .insert(users)
    .values([
      { email, role: "customer" },
      { email: collabEmail, role: "collaborator" },
    ])
    .returning({ id: users.id, email: users.email });
  userId = inserted.find((row) => row.email === email)!.id;
  collabId = inserted.find((row) => row.email === collabEmail)!.id;

  const orderRows = await db
    .insert(orders)
    .values([
      {
        orderNumber: `RET-${suffix}-OLD`,
        userId,
        guestEmail: email,
        status: "delivered",
        currency: "USD",
        subtotalInCents: 5000,
        totalInCents: 5000,
        metadata: { note: "old pii" },
        createdAt: OLD,
        updatedAt: OLD,
      },
      {
        orderNumber: `RET-${suffix}-HELD`,
        userId,
        guestEmail: email,
        status: "delivered",
        currency: "USD",
        subtotalInCents: 7000,
        totalInCents: 7000,
        metadata: { note: "held pii" },
        createdAt: OLD,
        updatedAt: OLD,
      },
    ])
    .returning({ id: orders.id });
  oldOrderId = orderRows[0]!.id;
  heldOrderId = orderRows[1]!.id;

  await db.insert(orderAddresses).values([
    {
      orderId: oldOrderId,
      type: "shipping",
      fullName: "Old Buyer",
      line1: "1 Old St",
      city: "Austin",
      state: "TX",
      postalCode: "78701",
      country: "US",
    },
    {
      orderId: heldOrderId,
      type: "shipping",
      fullName: "Held Buyer",
      line1: "2 Held St",
      city: "Austin",
      state: "TX",
      postalCode: "78701",
      country: "US",
    },
  ]);
  await db.insert(payments).values([
    {
      orderId: oldOrderId,
      provider: "stripe",
      externalId: `pi_ret_${suffix}_old`,
      status: "paid",
      amountInCents: 5000,
      currency: "USD",
      payload: { email },
    },
    {
      orderId: heldOrderId,
      provider: "stripe",
      externalId: `pi_ret_${suffix}_held`,
      status: "paid",
      amountInCents: 7000,
      currency: "USD",
      payload: { email },
    },
  ]);

  const [booking] = await db
    .insert(bookings)
    .values({
      bookingNumber: `RET-${suffix}-B`,
      orderId: oldOrderId,
      userId,
      customerEmail: email,
      customerName: "Old Buyer",
      collaboratorId: collabId,
      scheduledStartAt: OLD_3Y,
      scheduledEndAt: new Date(OLD_3Y.getTime() + 30 * 60 * 1000),
      status: "completed",
      customerNotes: "old note",
      collaboratorNotes: "staff note",
      meetingUrl: "https://meet.example/old",
      createdAt: OLD_3Y,
      updatedAt: OLD_3Y,
    })
    .returning({ id: bookings.id });
  bookingId = booking!.id;

  const contacts = await db
    .insert(contactMessages)
    .values([
      {
        name: "Old Visitor",
        email,
        body: "old message",
        status: "replied",
        createdAt: OLD_3Y,
        updatedAt: OLD_3Y,
      },
      {
        name: "Held Visitor",
        email,
        body: "held message",
        status: "replied",
        createdAt: OLD_3Y,
        updatedAt: OLD_3Y,
      },
      {
        name: "Claimed Visitor",
        email,
        body: "claimed message",
        status: "replied",
        notificationStatus: "pending",
        notificationAttemptId: "66666666-6666-4666-8666-666666666666",
        notificationAttemptStartedAt: OLD_3Y,
        createdAt: OLD_3Y,
        updatedAt: OLD_3Y,
      },
    ])
    .returning({ id: contactMessages.id });
  contactId = contacts[0]!.id;
  heldContactId = contacts[1]!.id;
  claimedContactId = contacts[2]!.id;

  const [deliverable] = await db
    .insert(deliverables)
    .values({
      orderId: oldOrderId,
      userId,
      title: "Old guide",
      storagePath: `retention/${suffix}/old.pdf`,
      fileSize: 100,
      metadata: { old: true },
      createdAt: OLD_3Y,
    })
    .returning({ id: deliverables.id });
  deliverableId = deliverable!.id;

  const [request] = await db
    .insert(privacyRequests)
    .values({
      userId,
      type: "access",
      status: "resolved",
      channel: "account",
      subjectEmail: email,
      responseDueAt: OLD_3Y,
      executionDueAt: OLD_3Y,
      respondedAt: OLD_3Y,
      responseSummary: "resolved",
      closedAt: OLD_3Y,
      createdAt: OLD_3Y,
      updatedAt: OLD_3Y,
    })
    .returning({ id: privacyRequests.id });
  requestId = request!.id;

  const [deletion] = await db
    .insert(accountDeletionRequests)
    .values({
      userId,
      status: "completed",
      scheduledFor: OLD_3Y,
      completedAt: OLD_3Y,
      createdAt: OLD_3Y,
      updatedAt: OLD_3Y,
    })
    .returning({ id: accountDeletionRequests.id });
  deletionRequestId = deletion!.id;

  webhookId = randomUUID();
  await db.insert(processedWebhookEvents).values({
    id: webhookId,
    provider: "stripe",
    eventId: `evt_${suffix}`,
    eventType: "payment_intent.succeeded",
    payload: { email },
    processedAt: OLD_3Y,
  });

  await db.insert(jobs).values({
    id: jobId,
    queue: "deliverables",
    name: "old",
    status: "completed",
    payload: {},
    createdAt: OLD_JOB,
    updatedAt: OLD_JOB,
  });

  await db.insert(rateLimitBuckets).values({
    key: `retention:${suffix}`,
    windowStart: OLD_3Y,
    count: 1,
    expiresAt: OLD_3Y,
  });

  await db.insert(sessions).values({
    id: sessionId,
    userId,
    token: `ret-${suffix}`,
    expiresAt: OLD_SESSION,
    createdAt: OLD_SESSION,
  });

  await db.insert(emailVerificationTokens).values({
    id: tokenId,
    userId,
    email,
    tokenHash: `hash-${suffix}`,
    purpose: "verify",
    expiresAt: OLD_3Y,
    createdAt: OLD_3Y,
  });

  const [heldOrder, heldContact] = await db
    .insert(privacyLegalHolds)
    .values([
      { entityType: "order", entityId: heldOrderId, reason: "open dispute" },
      { entityType: "contact_message", entityId: heldContactId, reason: "open dispute" },
    ])
    .returning({ id: privacyLegalHolds.id });
  holdIds.push(heldOrder!.id, heldContact!.id);

  const [oldAudit] = await db
    .insert(adminAuditLog)
    .values({
      action: "retention.test.old",
      entityType: "test",
      entityId: suffix,
      createdAt: OLD,
    })
    .returning({ id: adminAuditLog.id });
  oldAuditId = oldAudit!.id;
});

afterAll(async () => {
  await db.delete(privacyLegalHolds).where(inArray(privacyLegalHolds.id, holdIds));
  await db.delete(adminAuditLog).where(eq(adminAuditLog.id, oldAuditId));
  await db.delete(deliverables).where(eq(deliverables.id, deliverableId));
  await db
    .delete(contactMessages)
    .where(inArray(contactMessages.id, [contactId, heldContactId, claimedContactId]));
  await db.delete(bookings).where(eq(bookings.id, bookingId));
  await db.delete(payments).where(inArray(payments.orderId, [oldOrderId, heldOrderId]));
  await db.delete(orderAddresses).where(inArray(orderAddresses.orderId, [oldOrderId, heldOrderId]));
  await db.delete(orders).where(inArray(orders.id, [oldOrderId, heldOrderId]));
  await db.delete(privacyRequests).where(eq(privacyRequests.id, requestId));
  await db.delete(accountDeletionRequests).where(eq(accountDeletionRequests.id, deletionRequestId));
  await db.delete(processedWebhookEvents).where(eq(processedWebhookEvents.id, webhookId));
  await db.delete(jobs).where(eq(jobs.id, jobId));
  await db.delete(rateLimitBuckets).where(eq(rateLimitBuckets.key, `retention:${suffix}`));
  await db.delete(sessions).where(eq(sessions.id, sessionId));
  await db.delete(emailVerificationTokens).where(eq(emailVerificationTokens.id, tokenId));
  await db.delete(users).where(inArray(users.id, [userId, collabId]));
});

describe("Integration: retention dry-run and enforcement", () => {
  it("counts due rows without mutating in dry-run mode", async () => {
    const result = await runRetention({
      mode: "dry_run",
      now: NOW,
      database: db,
      storage,
      batchSize: 5_000,
      auditPurge: false,
    });
    expect(result.tables.sessions?.due).toBeGreaterThanOrEqual(1);
    expect(result.tables.orders?.due).toBeGreaterThanOrEqual(2);
    expect(result.tables.bookings?.due).toBeGreaterThanOrEqual(1);
    expect(result.tables.contactMessages?.due).toBeGreaterThanOrEqual(3);
    expect(result.tables.deliverables?.due).toBeGreaterThanOrEqual(1);
    expect(result.tables.emailTokens?.due).toBeGreaterThanOrEqual(1);
    expect(result.tables.webhookEvents?.due).toBeGreaterThanOrEqual(1);

    const [order] = await db.select().from(orders).where(eq(orders.id, oldOrderId)).limit(1);
    expect(order?.guestEmail).toBe(email);
    const [session] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
    expect(session).toBeDefined();
    expect(deletedFiles).toEqual([]);
  });

  it("enforces the policy while respecting holds and preserving financial totals", async () => {
    const result = await runRetention({
      mode: "enforce",
      now: NOW,
      database: db,
      storage,
      batchSize: 5_000,
      auditPurge: false,
    });
    expect(result.tables.sessions?.applied).toBeGreaterThanOrEqual(1);
    expect(result.tables.orders?.applied).toBeGreaterThanOrEqual(1);
    expect(result.tables.orders?.skipped).toBeGreaterThanOrEqual(1);
    expect(result.tables.contactMessages?.skipped).toBeGreaterThanOrEqual(2);
    expect(result.tables.deliverables?.applied).toBeGreaterThanOrEqual(1);
    expect(deletedFiles).toContain(`retention/${suffix}/old.pdf`);

    const [order] = await db.select().from(orders).where(eq(orders.id, oldOrderId)).limit(1);
    expect(order).toMatchObject({ totalInCents: 5000, guestEmail: null, metadata: {} });
    const [address] = await db
      .select()
      .from(orderAddresses)
      .where(eq(orderAddresses.orderId, oldOrderId))
      .limit(1);
    expect(address).toMatchObject({ fullName: "Deleted customer", city: "REDACTED" });
    const [payment] = await db
      .select()
      .from(payments)
      .where(eq(payments.orderId, oldOrderId))
      .limit(1);
    expect(payment?.payload).toEqual({});

    const [heldOrder] = await db.select().from(orders).where(eq(orders.id, heldOrderId)).limit(1);
    expect(heldOrder?.guestEmail).toBe(email);
    const [heldContact] = await db
      .select()
      .from(contactMessages)
      .where(eq(contactMessages.id, heldContactId))
      .limit(1);
    expect(heldContact?.body).toBe("held message");
    const [claimedContact] = await db
      .select()
      .from(contactMessages)
      .where(eq(contactMessages.id, claimedContactId))
      .limit(1);
    expect(claimedContact?.notificationAttemptId).toBe("66666666-6666-4666-8666-666666666666");

    const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    expect(booking).toMatchObject({ customerEmail: null, customerName: null, status: "completed" });

    const [deliverable] = await db
      .select()
      .from(deliverables)
      .where(eq(deliverables.id, deliverableId))
      .limit(1);
    expect(deliverable).toMatchObject({ userId: null, metadata: { anonymized: true } });

    const [session] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
    expect(session).toBeUndefined();
    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
    expect(job).toBeUndefined();
  });

  it("is idempotent after enforcement", async () => {
    deletedFiles.length = 0;
    const result = await runRetention({
      mode: "enforce",
      now: NOW,
      database: db,
      storage,
      batchSize: 5_000,
      auditPurge: false,
    });
    expect(result.tables.orders?.applied).toBeGreaterThanOrEqual(0);
    expect(deletedFiles).toEqual([]);
  });

  it("requires the audit opt-in and preserves held audit rows", async () => {
    const skipped = await runRetention({
      mode: "enforce",
      now: NOW,
      database: db,
      storage,
      batchSize: 5_000,
      auditPurge: false,
    });
    expect(skipped.tables.audit?.skipped).toBeGreaterThanOrEqual(1);
    expect(skipped.tables.audit?.note).toContain("audit purge disabled");
    expect(
      await db.select().from(adminAuditLog).where(eq(adminAuditLog.id, oldAuditId)),
    ).toHaveLength(1);

    const [hold] = await db
      .insert(privacyLegalHolds)
      .values({
        entityType: "admin_audit_log",
        entityId: oldAuditId,
        reason: "retention test hold",
      })
      .returning({ id: privacyLegalHolds.id });

    const held = await runRetention({
      mode: "enforce",
      now: NOW,
      database: db,
      storage,
      batchSize: 5_000,
      auditPurge: true,
    });
    expect(held.tables.audit?.skipped).toBeGreaterThanOrEqual(1);
    expect(
      await db.select().from(adminAuditLog).where(eq(adminAuditLog.id, oldAuditId)),
    ).toHaveLength(1);

    await db
      .update(privacyLegalHolds)
      .set({ releasedAt: new Date() })
      .where(eq(privacyLegalHolds.id, hold!.id));

    const purged = await runRetention({
      mode: "enforce",
      now: NOW,
      database: db,
      storage,
      batchSize: 5_000,
      auditPurge: true,
    });
    expect(purged.tables.audit?.applied).toBeGreaterThanOrEqual(1);
    expect(
      await db.select().from(adminAuditLog).where(eq(adminAuditLog.id, oldAuditId)),
    ).toHaveLength(0);
    await db.delete(privacyLegalHolds).where(eq(privacyLegalHolds.id, hold!.id));
  });
});
