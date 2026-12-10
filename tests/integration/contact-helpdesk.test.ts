import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray, like } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog, contactMessages, rateLimitBuckets, users } from "@/infrastructure/db/schema";
import {
  addContactInternalNote,
  assignContactMessage,
  bulkUpdateContactMessages,
  countFilteredContactMessages,
  getContactMessageDetail,
  listContactExportRows,
  listContactMessages,
  replyToContactMessage,
  serializeContactCsv,
  setContactMessageTags,
  submitContactMessage,
} from "@/modules/contact/service";
import { CONTACT_CONSENT_VERSION } from "@/modules/contact/consent-version";

const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const domain = `helpdesk-${stamp}.test`;
const emailFor = (name: string) => `${name}@${domain}`;
let submission = 0;
let adminId: string;
let nonAdminId: string;
const messageIds: string[] = [];

const base = {
  name: "Ada Lovelace",
  email: emailFor("ada"),
  subject: "Where is my order?",
  orderNumber: "ORD-175",
  message: "The tracking link has not updated.",
};

function submissionOptions() {
  return {
    ip: `203.0.113.${(submission += 1) % 240}`,
    consent: "on",
    consentVersion: CONTACT_CONSENT_VERSION,
  };
}

async function createMessage(overrides: Partial<typeof base> = {}) {
  const result = await submitContactMessage(
    { ...base, email: emailFor(`ada-${submission}`), ...overrides },
    submissionOptions(),
  );
  expect(result.id).toBeTruthy();
  messageIds.push(result.id!);
  return result.id!;
}

beforeAll(async () => {
  const staff = await db.select({ id: users.id, role: users.role }).from(users);
  adminId = staff.find((row) => row.role === "admin")!.id;
  nonAdminId =
    staff.find((row) => row.role === "collaborator")?.id ??
    staff.find((row) => row.role === "customer")!.id;
});

afterAll(async () => {
  if (messageIds.length > 0) {
    await db.delete(adminAuditLog).where(inArray(adminAuditLog.entityId, messageIds));
    await db.delete(contactMessages).where(inArray(contactMessages.id, messageIds));
  }
  await db.delete(rateLimitBuckets).where(like(rateLimitBuckets.key, "contact:%"));
});

describe("Integration: contact helpdesk core (ISS-175)", () => {
  it("stores internal notes without email and keeps them out of the visitor thread", async () => {
    const id = await createMessage({ email: emailFor("note") });
    const note = await addContactInternalNote({
      id,
      actorUserId: adminId,
      body: "Customer called; waiting for the carrier.",
    });
    expect(note.isInternalNote).toBe(true);
    expect(note.sentAt).toBeNull();
    expect(note.providerMessageId).toBeNull();

    const detail = await getContactMessageDetail(id);
    expect(detail?.replies).toHaveLength(1);
    expect(detail?.replies[0]).toMatchObject({
      body: "Customer called; waiting for the carrier.",
      isInternalNote: true,
    });
    expect(detail?.status).toBe("open");
    const audit = await db.select().from(adminAuditLog);
    expect(audit.some((row) => row.action === "contact.message.note" && row.entityId === id)).toBe(
      true,
    );
  });

  it("assigns to an active admin, rejects a collaborator, and audits the change", async () => {
    const id = await createMessage({ email: emailFor("assign") });
    await expect(
      assignContactMessage({ id, actorUserId: adminId, assigneeUserId: nonAdminId }),
    ).rejects.toMatchObject({ code: "invalid_input" });

    await assignContactMessage({ id, actorUserId: adminId, assigneeUserId: adminId });
    expect((await getContactMessageDetail(id))?.assignedToUserId).toBe(adminId);

    await assignContactMessage({ id, actorUserId: adminId, assigneeUserId: null });
    expect((await getContactMessageDetail(id))?.assignedToUserId).toBeNull();

    const audit = await db.select().from(adminAuditLog);
    expect(
      audit.filter((row) => row.action === "contact.message.assign" && row.entityId === id),
    ).toHaveLength(2);
  });

  it("replaces tags and filters by tag and assignee", async () => {
    const id = await createMessage({ email: emailFor("tags") });
    await assignContactMessage({ id, actorUserId: adminId, assigneeUserId: adminId });
    await setContactMessageTags({
      id,
      actorUserId: adminId,
      tags: ["Return", "privacy", "return"],
    });

    const detail = await getContactMessageDetail(id);
    expect(detail?.tags).toEqual(["privacy", "return"]);

    const byTag = await listContactMessages({
      status: "all",
      tag: "return",
      q: emailFor("tags"),
    });
    expect(byTag.map((row) => row.id)).toEqual([id]);

    const byAssignee = await listContactMessages({
      status: "all",
      assignedTo: adminId,
      q: emailFor("tags"),
    });
    expect(byAssignee.map((row) => row.id)).toEqual([id]);
    expect(await countFilteredContactMessages({ status: "all", tag: "return" })).toBeGreaterThan(0);

    await expect(
      setContactMessageTags({
        id,
        actorUserId: adminId,
        tags: ["x".repeat(51)],
      }),
    ).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("replies by email, logs the provider id, and moves the message to replied", async () => {
    const id = await createMessage({ email: emailFor("reply"), subject: "Delivery question" });
    const reply = await replyToContactMessage({
      id,
      actorUserId: adminId,
      body: "Thanks for reaching out. The carrier has your parcel.",
    });
    expect(reply.providerMessageId).toBeTruthy();
    expect(reply.sentAt).toBeInstanceOf(Date);
    expect(reply.isInternalNote).toBe(false);

    const detail = await getContactMessageDetail(id);
    expect(detail?.status).toBe("replied");
    expect(detail?.firstRepliedAt).toBeInstanceOf(Date);
    expect(detail?.replies.some((row) => row.id === reply.id)).toBe(true);

    const audit = await db.select().from(adminAuditLog);
    expect(
      audit.some((row) => row.action === "contact.message.reply" && row.entityId === id),
    ).toBe(true);

    await expect(
      replyToContactMessage({ id, actorUserId: adminId, body: "   " }),
    ).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("exports the filtered rows with assignment and tags", async () => {
    const id = await createMessage({ email: emailFor("export"), subject: 'Quote, "urgent"' });
    await assignContactMessage({ id, actorUserId: adminId, assigneeUserId: adminId });
    await setContactMessageTags({ id, actorUserId: adminId, tags: ["return"] });

    const rows = await listContactExportRows({ status: "all", q: emailFor("export") });
    expect(rows.map((row) => row.id)).toEqual([id]);
    expect(rows[0]?.assigneeEmail).toBeTruthy();
    expect(rows[0]?.tags).toEqual(["return"]);

    const csv = serializeContactCsv(rows);
    expect(csv).toContain("id,created_at,status,name,email,subject");
    expect(csv).toContain('"Quote, ""urgent"""');
    expect(csv).toContain("return");
  });

  it("applies bulk status and delete, reporting skipped rows", async () => {
    const first = await createMessage({ email: emailFor("bulk-a") });
    const second = await createMessage({ email: emailFor("bulk-b") });
    const read = await bulkUpdateContactMessages({
      ids: [first, second],
      action: "read",
      actorUserId: adminId,
    });
    expect(read).toEqual({ updated: 2, skipped: 0 });
    expect((await getContactMessageDetail(first))?.status).toBe("read");

    const deleted = await bulkUpdateContactMessages({
      ids: [first, "00000000-0000-4000-8000-000000000000"],
      action: "delete",
      actorUserId: adminId,
    });
    expect(deleted).toEqual({ updated: 1, skipped: 1 });
    expect(await getContactMessageDetail(first)).toBeNull();
  });

  it("searches by name, email, subject, body, and order number", async () => {
    const id = await createMessage({ email: emailFor("search"), subject: "Warranty claim" });
    for (const q of ["Warranty claim", "ORD-175", emailFor("search"), "tracking link"]) {
      const rows = await listContactMessages({ status: "all", q });
      expect(rows.some((row) => row.id === id)).toBe(true);
    }
    const oldest = await listContactMessages({ status: "all", q: emailFor("search"), sort: "oldest" });
    expect(oldest[0]?.id).toBe(id);
  });
});
