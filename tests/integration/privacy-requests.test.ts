import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { and, eq, inArray, like } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import {
  adminAuditLog,
  privacyLegalHolds,
  privacyRequests,
  rateLimitBuckets,
  users,
} from "@/infrastructure/db/schema";
import { createSessionToken } from "@/modules/identity/service";
import {
  countPrivacyRequests,
  createPrivacyRequest,
  hasActiveLegalHold,
  listPrivacyRequests,
  listUserPrivacyRequests,
  placeLegalHold,
  PrivacyRequestError,
  releaseLegalHold,
  updatePrivacyRequest,
} from "@/modules/privacy/requests";
import {
  GET as privacyGET,
  POST as privacyPOST,
} from "@/app/api/v1/account/privacy-requests/route";

const BASE = "http://localhost:3000";
const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const customerEmail = `arco-${suffix}@example.test`;
const otherEmail = `arco-other-${suffix}@example.test`;
const adminEmail = `arco-admin-${suffix}@example.test`;
const NOW = new Date("2026-01-05T09:00:00.000Z");

let customerId: string;
let otherId: string;
let adminId: string;
let customerToken: string;
const requestIds: string[] = [];
const holdIds: string[] = [];
let rateLimitIdsBefore = new Set<string>();

function request(path: string, token?: string, body?: unknown): NextRequest {
  return new NextRequest(`${BASE}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const context = { params: Promise.resolve({}) };

beforeAll(async () => {
  const inserted = await db
    .insert(users)
    .values([
      { email: customerEmail, role: "customer" },
      { email: otherEmail, role: "customer" },
      { email: adminEmail, role: "admin" },
    ])
    .returning({ id: users.id, email: users.email });
  customerId = inserted.find((row) => row.email === customerEmail)!.id;
  otherId = inserted.find((row) => row.email === otherEmail)!.id;
  adminId = inserted.find((row) => row.email === adminEmail)!.id;
  customerToken = await createSessionToken(customerId);

  const existingBuckets = await db
    .select({ id: rateLimitBuckets.id })
    .from(rateLimitBuckets)
    .where(like(rateLimitBuckets.key, "privacy_request:%"));
  rateLimitIdsBefore = new Set(existingBuckets.map((row) => row.id));
});

afterAll(async () => {
  if (requestIds.length > 0) {
    await db.delete(privacyRequests).where(inArray(privacyRequests.id, requestIds));
  }
  if (holdIds.length > 0) {
    await db.delete(privacyLegalHolds).where(inArray(privacyLegalHolds.id, holdIds));
  }
  await db
    .delete(adminAuditLog)
    .where(inArray(adminAuditLog.actorUserId, [customerId, otherId, adminId]));

  // Only remove limiter rows this test created.
  const buckets = await db
    .select({ id: rateLimitBuckets.id })
    .from(rateLimitBuckets)
    .where(like(rateLimitBuckets.key, "privacy_request:%"));
  const created = buckets.filter((row) => !rateLimitIdsBefore.has(row.id)).map((row) => row.id);
  if (created.length > 0) {
    await db.delete(rateLimitBuckets).where(inArray(rateLimitBuckets.id, created));
  }

  await db.delete(users).where(inArray(users.id, [customerId, otherId, adminId]));
});

describe("Integration: ARCO privacy requests", () => {
  it("creates a request with 20 + 15 business-day anchors and an audit row", async () => {
    const created = await createPrivacyRequest({
      type: "access",
      channel: "account",
      subjectEmail: `  ${customerEmail.toUpperCase()} `,
      details: "Please send a copy of my data.",
      userId: customerId,
      actorUserId: customerId,
      now: NOW,
    });
    requestIds.push(created.id);

    expect(created).toMatchObject({
      userId: customerId,
      type: "access",
      status: "received",
      channel: "account",
      subjectEmail: customerEmail,
    });
    expect(created.responseDueAt.toISOString()).toBe("2026-02-02T09:00:00.000Z");
    expect(created.executionDueAt?.toISOString()).toBe("2026-02-23T09:00:00.000Z");

    const audit = await db
      .select({ action: adminAuditLog.action, after: adminAuditLog.after })
      .from(adminAuditLog)
      .where(
        and(
          eq(adminAuditLog.entityType, "privacy_request"),
          eq(adminAuditLog.entityId, created.id),
        ),
      );
    expect(audit).toEqual([
      {
        action: "privacy.request_created",
        after: { type: "access", status: "received", channel: "account" },
      },
    ]);
    expect(JSON.stringify(audit)).not.toContain(customerEmail);
  });

  it("scopes the account list and API to the signed-in subject", async () => {
    const other = await createPrivacyRequest({
      type: "opposition",
      channel: "email",
      subjectEmail: otherEmail,
      userId: otherId,
      now: NOW,
    });
    requestIds.push(other.id);

    const own = await listUserPrivacyRequests(customerId);
    expect(own.map((row) => row.id)).toEqual([requestIds[0]]);

    const response = await privacyGET(
      request("/api/v1/account/privacy-requests", customerToken),
      context,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: Array<{ id: string; subjectEmail?: string }> };
    expect(body.data.map((row) => row.id)).toEqual([requestIds[0]]);
    expect(JSON.stringify(body)).not.toContain(otherEmail);
  });

  it("creates from the account API with the session email and account channel", async () => {
    const response = await privacyPOST(
      request("/api/v1/account/privacy-requests", customerToken, {
        type: "rectification",
        details: "My name is misspelled on the booking.",
      }),
      context,
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { data: { id: string; type: string; channel: string } };
    requestIds.push(body.data.id);
    expect(body.data).toMatchObject({ type: "rectification", channel: "account" });

    const [stored] = await db
      .select()
      .from(privacyRequests)
      .where(eq(privacyRequests.id, body.data.id))
      .limit(1);
    expect(stored?.subjectEmail).toBe(customerEmail);
    expect(stored?.userId).toBe(customerId);
  });

  it("requires authentication", async () => {
    const response = await privacyGET(request("/api/v1/account/privacy-requests"), context);
    expect(response.status).toBe(401);
  });

  it("enforces the state machine and requires a response to close", async () => {
    const id = requestIds[0]!;

    await expect(
      updatePrivacyRequest({ id, status: "resolved", actorUserId: adminId, now: NOW }),
    ).rejects.toMatchObject({ code: "invalid_transition" });

    const reviewing = await updatePrivacyRequest({
      id,
      status: "in_review",
      actorUserId: adminId,
      responseSummary: "Holiday moved the deadline; owner notified.",
      now: NOW,
    });
    expect(reviewing.status).toBe("in_review");
    expect(reviewing.handledByUserId).toBe(adminId);
    expect(reviewing.responseSummary).toBe("Holiday moved the deadline; owner notified.");
    expect(reviewing.respondedAt).toBeNull();

    await expect(
      updatePrivacyRequest({ id, status: "received", actorUserId: adminId, now: NOW }),
    ).rejects.toBeInstanceOf(PrivacyRequestError);

    await expect(
      updatePrivacyRequest({ id, status: "resolved", actorUserId: adminId, now: NOW }),
    ).rejects.toMatchObject({ code: "response_required" });

    const resolved = await updatePrivacyRequest({
      id,
      status: "resolved",
      actorUserId: adminId,
      responseSummary: "Export prepared and delivered to the verified address.",
      now: new Date("2026-01-06T09:00:00.000Z"),
    });
    expect(resolved).toMatchObject({
      status: "resolved",
      responseSummary: "Export prepared and delivered to the verified address.",
    });
    expect(resolved.respondedAt?.toISOString()).toBe("2026-01-06T09:00:00.000Z");
    expect(resolved.closedAt?.toISOString()).toBe("2026-01-06T09:00:00.000Z");

    await expect(
      updatePrivacyRequest({ id, status: "in_review", actorUserId: adminId }),
    ).rejects.toBeInstanceOf(PrivacyRequestError);

    const audits = await db
      .select({ action: adminAuditLog.action })
      .from(adminAuditLog)
      .where(eq(adminAuditLog.entityId, id));
    expect(audits.map((row) => row.action)).toContain("privacy.request_updated");
  });

  it("filters the inbox and counts overdue active requests", async () => {
    const open = await listPrivacyRequests({ status: "open", type: "all" });
    const openIds = open.map((row) => row.id);
    expect(openIds).toEqual(expect.arrayContaining([requestIds[1], requestIds[2]]));
    expect(openIds).not.toContain(requestIds[0]);

    const rectification = await listPrivacyRequests({ status: "all", type: "rectification" });
    expect(rectification.map((row) => row.id)).toEqual(expect.arrayContaining([requestIds[2]]));

    const totals = await countPrivacyRequests(new Date("2026-02-03T09:00:00.000Z"));
    expect(totals.received).toBeGreaterThanOrEqual(1);
    expect(totals.open).toBeGreaterThanOrEqual(2);
    // Request [1] was created with the pinned January `now`; the API request
    // uses the real clock, so only the pinned one is overdue at 2026-02-03.
    expect(totals.overdue).toBeGreaterThanOrEqual(1);
  });

  it("places and releases a legal hold without deleting history", async () => {
    const hold = await placeLegalHold({
      entityType: "privacy_request",
      entityId: requestIds[1]!,
      reason: "Open dispute with the subject",
      actorUserId: adminId,
    });
    holdIds.push(hold.id);
    expect(await hasActiveLegalHold("privacy_request", requestIds[1]!)).toBe(true);
    expect(await hasActiveLegalHold(" privacy_request ", ` ${requestIds[1]!} `)).toBe(true);

    const released = await releaseLegalHold({ id: hold.id, actorUserId: adminId });
    expect(released.releasedAt).toBeInstanceOf(Date);
    expect(await hasActiveLegalHold("privacy_request", requestIds[1]!)).toBe(false);
  });
});
