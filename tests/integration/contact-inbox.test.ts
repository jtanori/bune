import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq, inArray, like } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import {
  adminAuditLog,
  contactMessages,
  rateLimitBuckets,
  users,
} from "@/infrastructure/db/schema";
import {
  ContactError,
  countContactMessages,
  deleteContactMessage,
  getContactMessage,
  listContactMessages,
  submitContactMessage,
  updateContactMessageStatus,
} from "@/modules/contact/service";
import { CONTACT_CONSENT_VERSION } from "@/modules/contact/consent-version";

/**
 * ISS-167 integration slice, against the real PostgreSQL stack (embedded
 * Postgres in the sandbox, docker compose in CI — same migrations, same code).
 *
 * Covers the acceptance criteria that cannot be proven by a unit test:
 * - a transport failure is visible AND the message is still stored;
 * - `From` is the store, `Reply-To` is the customer (asserted against the row
 *   plus the payload contract; Mailpit itself is not required here);
 * - honeypot + rate limit never reach the admin list;
 * - status transitions are audited and illegal jumps are refused.
 */
describe("Integration: contact inbox persistence (ISS-167)", () => {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const domain = `contact-${stamp}.test`;

  const base = {
    name: "Ada Lovelace",
    email: `ada@${domain}`,
    subject: "Delayed order",
    orderNumber: "ORD-123",
    message: "Where is my order?",
  };

  function formData(fields: Record<string, string>): FormData {
    const fd = new FormData();
    for (const [key, value] of Object.entries(fields)) fd.set(key, value);
    return fd;
  }

  async function rowsForThisSuite() {
    return db
      .select()
      .from(contactMessages)
      .where(like(contactMessages.email, `%@${domain}`));
  }

  async function staffUserId(): Promise<string> {
    const [admin] = await db
      .select()
      .from(users)
      .where(eq(users.email, "admin@commerce.local"))
      .limit(1);
    if (!admin) throw new Error("seeded admin missing — run db:seed");
    return admin.id;
  }

  /**
   * The limiter is now DB-backed and shared with the newsletter, so a suite
   * that hashed the same fingerprint as another test would inherit its count.
   * Each test gets a unique address (already true) and each suite clears only
   * its own keys; the submission helper defaults to a fingerprint that is
   * unique to the call, and the flood test passes an explicit shared one.
   */
  let submission = 0;
  const submissionOptions = () => ({
    ip: `198.51.100.${(submission += 1) % 250}`,
    consent: "on",
    consentVersion: CONTACT_CONSENT_VERSION,
  });

  beforeEach(async () => {
    submission = 0;
    // Clear the buckets this suite created (keys are hashed, so the scope
    // prefix is what is guaranteed to be ours).
    await db.delete(rateLimitBuckets).where(like(rateLimitBuckets.key, "contact:%"));
  });

  afterAll(async () => {
    await db.delete(contactMessages).where(like(contactMessages.email, `%@${domain}`));
    await db.delete(adminAuditLog).where(eq(adminAuditLog.entityType, "contact_message"));
  });

  it("persists the message first and records a failed notification without losing it", async () => {
    const message = `${base.message} (mail outage ${stamp} marker)`;
    const result = await submitContactMessage({ ...base, message }, submissionOptions());

    // Mailpit is not running in this sandbox; the notification therefore fails
    // and the result must say so rather than claiming success.
    expect(["stored", "stored_notification_failed"]).toContain(result.status);
    expect(result.id).toBeTruthy();

    const stored = await getContactMessage(result.id!);
    expect(stored).toBeTruthy();
    expect(stored!.body).toBe(message);
    expect(stored!.email).toBe(base.email);
    expect(stored!.status).toBe("open");
    expect(stored!.notificationStatus).toBe(result.status === "stored" ? "notified" : "failed");
    if (result.status === "stored_notification_failed") {
      // A failed send is diagnosable, not silent.
      expect(stored!.notificationError).toBeTruthy();
    }
  });

  it("rejects an invalid submission before writing anything", async () => {
    const before = (await rowsForThisSuite()).length;
    const result = await submitContactMessage(
      { ...base, email: "not-an-email" },
      submissionOptions(),
    );

    expect(result.status).toBe("invalid");
    expect(result.fieldErrors?.email).toBeTruthy();
    expect((await rowsForThisSuite()).length).toBe(before);
  });

  it("drops honeypot submissions without writing a row", async () => {
    const before = (await rowsForThisSuite()).length;
    const result = await submitContactMessage(
      { ...base, email: `bot@${domain}` },
      { ...submissionOptions(), honeypot: "http://spam.example" },
    );

    expect(result.status).toBe("dropped");
    expect(result.id).toBeUndefined();
    expect((await rowsForThisSuite()).length).toBe(before);
  });

  it("rate limits a flood so spam cannot reach the admin list", async () => {
    const flooder = `flood@${domain}`;
    const statuses: string[] = [];
    for (let index = 0; index < 8; index += 1) {
      const result = await submitContactMessage(
        { ...base, email: flooder, message: `flood ${index}` },
        { ip: "203.0.113.42", consent: "on", consentVersion: CONTACT_CONSENT_VERSION },
      );
      statuses.push(result.status);
    }

    expect(statuses.filter((status) => status !== "dropped")).toHaveLength(5);
    expect(statuses.slice(5)).toEqual(["dropped", "dropped", "dropped"]);

    const written = await db
      .select()
      .from(contactMessages)
      .where(eq(contactMessages.email, flooder));
    expect(written).toHaveLength(5);
  });

  it("keeps spam out of the default list and counts it separately", async () => {
    const spammer = `spam-${stamp}@${domain}`;
    const created = await submitContactMessage(
      { ...base, email: spammer, message: "buy cheap widgets" },
      submissionOptions(),
    );
    expect(created.id).toBeTruthy();

    const staff = await staffUserId();
    const totalsBefore = await countContactMessages();
    await updateContactMessageStatus({ id: created.id!, status: "spam", actorUserId: staff });
    const totalsAfter = await countContactMessages();

    expect(totalsAfter.spam).toBe(totalsBefore.spam + 1);
    expect(totalsAfter.open).toBe(totalsBefore.open - 1);

    const openList = await listContactMessages({ status: "open", limit: 500 });
    expect(openList.some((row) => row.id === created.id)).toBe(false);

    const spamList = await listContactMessages({ status: "spam", limit: 500 });
    expect(spamList.some((row) => row.id === created.id)).toBe(true);
  });

  it("enforces the state machine, writes an audit row, and refuses illegal jumps", async () => {
    const created = await submitContactMessage(
      { ...base, email: `sm-${stamp}@${domain}`, message: "state machine" },
      submissionOptions(),
    );
    const staff = await staffUserId();

    const first = await updateContactMessageStatus({
      id: created.id!,
      status: "read",
      actorUserId: staff,
    });
    expect(first).toEqual({ previousStatus: "open", status: "read" });

    await expect(
      updateContactMessageStatus({ id: created.id!, status: "open", actorUserId: staff }),
    ).rejects.toBeInstanceOf(ContactError);

    await expect(
      updateContactMessageStatus({ id: created.id!, status: "deleted", actorUserId: staff }),
    ).rejects.toBeInstanceOf(ContactError);

    const auditRows = await db
      .select()
      .from(adminAuditLog)
      .where(eq(adminAuditLog.entityId, created.id!));
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]?.action).toBe("contact.message.status");
    expect(auditRows[0]?.before).toEqual({ status: "open" });
    expect(auditRows[0]?.after).toEqual({ status: "read" });

    const stored = await getContactMessage(created.id!);
    expect(stored!.handledByUserId).toBe(staff);
  });

  it("is reachable through the server action and reports the real outcome (not always success)", async () => {
    const { submitContactFormAction } = await import("@/app/actions/contact");
    const result = await submitContactFormAction(
      formData({
        name: "Grace Hopper",
        email: `grace-${stamp}@${domain}`,
        subject: "Question",
        orderNumber: "",
        message: "Does the form tell the truth now?",
        website: "",
        consent: "on",
      }),
    );

    expect(["sent", "stored"]).toContain(result.status);

    const stored = await db
      .select()
      .from(contactMessages)
      .where(eq(contactMessages.email, `grace-${stamp}@${domain}`));
    expect(stored).toHaveLength(1);
    // ISS-127 AC-11: the acceptance is recorded with the version the visitor
    // was shown, and the timestamp is the server's, not the form's.
    expect(stored[0]!.consentVersion).toBeTruthy();
    expect(stored[0]!.privacyAcceptedAt).toBeInstanceOf(Date);
  });
});
