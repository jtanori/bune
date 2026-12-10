import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { EmailDeliveryError } from "@/modules/email/errors";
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
  reconcileContactDelivery,
  retryContactNotification,
  submitContactMessage,
  updateContactMessageStatus,
} from "@/modules/contact/service";
import { emailService } from "@/modules/email/service";
import { rateLimitKey } from "@/modules/rate-limit/buckets";
import { CONTACT_CONSENT_VERSION } from "@/modules/contact/consent-version";

// Server actions need a Next request context; preserve other header APIs for shared suites.
vi.mock("next/headers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/headers")>()),
  headers: async () => new Headers({ "x-real-ip": "198.51.100.99" }),
}));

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

  afterEach(() => vi.restoreAllMocks());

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

    // Capture availability varies; both outcomes must preserve the enquiry.
    expect(["stored", "stored_notification_failed"]).toContain(result.status);
    expect(result.id).toBeTruthy();

    const stored = await getContactMessage(result.id!);
    expect(stored).toBeTruthy();
    expect(stored!.body).toBe(message);
    expect(stored!.email).toBe(base.email);
    expect(stored!.status).toBe("open");
    expect(stored!.notificationStatus).toBe(result.status === "stored" ? "notified" : "pending");
    if (result.status === "stored_notification_failed")
      expect(stored!.notificationAttemptId).toBeTruthy();
  });

  it("retries a persisted failed notification and audits the outcome", async () => {
    const send = vi.spyOn(emailService, "send");
    try {
      send.mockRejectedValueOnce(new Error("simulated outage"));
      send.mockResolvedValue({ success: true, id: "test-id", provider: "mailpit" });
      const created = await submitContactMessage(
        { ...base, email: `retry-${stamp}@${domain}` },
        submissionOptions(),
      );
      expect(created.status).toBe("stored_notification_failed");
      const uncertain = await getContactMessage(created.id!);
      expect(uncertain?.notificationStatus).toBe("pending");
      const actorUserId = await staffUserId();
      await expect(
        retryContactNotification({ id: created.id!, actorUserId }),
      ).rejects.toMatchObject({ code: "delivery_pending" });
      await db
        .update(contactMessages)
        .set({ notificationAttemptStartedAt: new Date(Date.now() - 31 * 60 * 1000) })
        .where(eq(contactMessages.id, created.id!));
      await reconcileContactDelivery({
        id: created.id!,
        actorUserId,
        attemptId: uncertain!.notificationAttemptId,
        acknowledgmentAttemptId: uncertain!.acknowledgmentAttemptId,
        notification: "not_delivered",
        acknowledgment: "unchanged",
      });
      expect(
        await retryContactNotification({ id: created.id!, actorUserId: await staffUserId() }),
      ).toBe("sent");
      expect((await getContactMessage(created.id!))?.notificationStatus).toBe("notified");
      const audit = await db
        .select()
        .from(adminAuditLog)
        .where(eq(adminAuditLog.entityId, created.id!));
      expect(audit.some((row) => row.action === "contact.message.notification_retry")).toBe(true);
      expect(
        await retryContactNotification({ id: created.id!, actorUserId: await staffUserId() }),
      ).toBe("already_notified");
    } finally {
      send.mockRestore();
    }
  });

  it("serializes concurrent retries and records one successful send", async () => {
    const send = vi
      .spyOn(emailService, "send")
      .mockResolvedValue({ success: true, id: "test-id", provider: "mailpit" });
    const created = await submitContactMessage(
      { ...base, email: `concurrent-${stamp}@${domain}` },
      submissionOptions(),
    );
    await db
      .update(contactMessages)
      .set({ notificationStatus: "failed" })
      .where(eq(contactMessages.id, created.id!));
    send.mockClear();
    const actorUserId = await staffUserId();
    const result = await Promise.allSettled([
      retryContactNotification({ id: created.id!, actorUserId }),
      retryContactNotification({ id: created.id!, actorUserId }),
    ]);
    expect(result.filter((r) => r.status === "fulfilled" && r.value === "sent")).toHaveLength(1);
    expect(
      result.some(
        (r) =>
          (r.status === "rejected" && r.reason.code === "delivery_pending") ||
          (r.status === "fulfilled" && r.value === "already_notified"),
      ),
    ).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("releases the database while sending and fences a late retry finalization", async () => {
    const send = vi
      .spyOn(emailService, "send")
      .mockResolvedValue({ success: true, id: "test-id", provider: "mailpit" });
    const created = await submitContactMessage(
      { ...base, email: `late-${stamp}@${domain}` },
      submissionOptions(),
    );
    await db
      .update(contactMessages)
      .set({ notificationStatus: "failed" })
      .where(eq(contactMessages.id, created.id!));
    let release!: () => void;
    let started!: () => void;
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    send.mockImplementation(async () => {
      started();
      await gate;
      return { success: true, id: "late-id", provider: "mailpit" };
    });
    const actorUserId = await staffUserId();
    const retry = retryContactNotification({ id: created.id!, actorUserId });
    const bounded = <T>(promise: Promise<T>, ms: number, message: string): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      });
      return Promise.race([promise, timeout]).finally(() => {
        if (timer) clearTimeout(timer);
      });
    };
    let probe: Promise<unknown> | undefined;
    try {
      // Observe an early retry rejection instead of waiting forever for a send
      // that will never start. The rejection is always handled to avoid an
      // unhandled rejection if the send starts first.
      const earlyFailure = retry.then(
        () => null,
        (error: unknown) => ({ error }),
      );
      const settledFirst = await Promise.race([startedPromise.then(() => null), earlyFailure]);
      if (settledFirst) throw settledFirst.error;
      // A second DB operation must complete while the provider call is gated.
      probe = db
        .update(contactMessages)
        .set({ notificationAttemptStartedAt: new Date(Date.now() - 31 * 60 * 1000) })
        .where(eq(contactMessages.id, created.id!));
      await bounded(probe, 10_000, "database probe did not complete while the send was gated");
      const claimed = await getContactMessage(created.id!);
      expect(claimed?.notificationAttemptId).toBeTruthy();
      await expect(
        reconcileContactDelivery({
          id: created.id!,
          actorUserId,
          attemptId: null,
          acknowledgmentAttemptId: null,
          notification: "not_delivered",
          acknowledgment: "unchanged",
        }),
      ).rejects.toMatchObject({ code: "delivery_pending" });
      await reconcileContactDelivery({
        id: created.id!,
        actorUserId,
        attemptId: claimed!.notificationAttemptId,
        acknowledgmentAttemptId: claimed!.acknowledgmentAttemptId,
        notification: "not_delivered",
        acknowledgment: "unchanged",
      });
    } finally {
      release();
      // Open the gate first, then let the retry and any probe settle so no
      // database or provider work is left behind after the test.
      await (probe
        ? Promise.allSettled([
            retry,
            bounded(probe, 10_000, "database probe did not settle after release"),
          ])
        : Promise.allSettled([retry]));
    }
    expect(await retry).toBe("uncertain");
    expect((await getContactMessage(created.id!))?.notificationStatus).toBe("failed");
  });

  it("returns uncertain when retry finalization fails after the provider accepts", async () => {
    const send = vi
      .spyOn(emailService, "send")
      .mockResolvedValue({ success: true, id: "test-id", provider: "mailpit" });
    const created = await submitContactMessage(
      { ...base, email: `finalize-${stamp}@${domain}` },
      submissionOptions(),
    );
    await db
      .update(contactMessages)
      .set({ notificationStatus: "failed" })
      .where(eq(contactMessages.id, created.id!));
    send.mockClear();
    await db.execute(sql`drop trigger if exists test_fail_retry_audit on admin_audit_log`);
    await db.execute(sql`drop function if exists test_fail_retry_audit()`);
    await db.execute(sql`
      create function test_fail_retry_audit() returns trigger as $$
      begin
        if new.action = 'contact.message.notification_retry' then
          raise exception 'simulated finalization failure';
        end if;
        return new;
      end;
      $$ language plpgsql
    `);
    await db.execute(sql`
      create trigger test_fail_retry_audit before insert on admin_audit_log
      for each row execute function test_fail_retry_audit()
    `);
    try {
      expect(
        await retryContactNotification({ id: created.id!, actorUserId: await staffUserId() }),
      ).toBe("uncertain");
    } finally {
      await db.execute(sql`drop trigger if exists test_fail_retry_audit on admin_audit_log`);
      await db.execute(sql`drop function if exists test_fail_retry_audit()`);
    }
    expect(send).toHaveBeenCalledTimes(1);
    const row = await getContactMessage(created.id!);
    expect(row?.notificationStatus).toBe("failed");
    expect(row?.notificationAttemptId).toBeTruthy();
  });

  it("reconciles a legacy pre-consent pending acknowledgment without an outcome", async () => {
    const created = await submitContactMessage(
      { ...base, email: `legacy-${stamp}@${domain}` },
      submissionOptions(),
    );
    const actorUserId = await staffUserId();
    await db
      .update(contactMessages)
      .set({
        notificationStatus: "pending",
        notificationAttemptId: null,
        notificationAttemptStartedAt: null,
        acknowledgmentStatus: "pending",
        acknowledgmentAttemptId: null,
        acknowledgmentAttemptStartedAt: null,
        consentVersion: null,
        privacyAcceptedAt: null,
        createdAt: new Date(Date.now() - 31 * 60 * 1000),
      })
      .where(eq(contactMessages.id, created.id!));
    await reconcileContactDelivery({
      id: created.id!,
      actorUserId,
      attemptId: null,
      acknowledgmentAttemptId: null,
      notification: "not_delivered",
      acknowledgment: "unchanged",
    });
    const row = await getContactMessage(created.id!);
    expect(row?.notificationStatus).toBe("failed");
    expect(row?.acknowledgmentStatus).toBe("pending");
    expect(row?.notificationAttemptId).toBeNull();
    const audit = await db
      .select()
      .from(adminAuditLog)
      .where(eq(adminAuditLog.entityId, created.id!));
    expect(audit.some((entry) => entry.action === "contact.message.delivery_reconciled")).toBe(
      true,
    );
  });

  it("reconciles one delivery at a time and leaves the other claim fenced", async () => {
    const created = await submitContactMessage(
      { ...base, email: `one-at-a-time-${stamp}@${domain}` },
      submissionOptions(),
    );
    const actorUserId = await staffUserId();
    const notificationAttemptId = randomUUID();
    const acknowledgmentAttemptId = randomUUID();
    const old = new Date(Date.now() - 31 * 60 * 1000);
    await db
      .update(contactMessages)
      .set({
        notificationStatus: "pending",
        notificationAttemptId,
        notificationAttemptStartedAt: old,
        acknowledgmentStatus: "pending",
        acknowledgmentAttemptId,
        acknowledgmentAttemptStartedAt: old,
      })
      .where(eq(contactMessages.id, created.id!));

    await reconcileContactDelivery({
      id: created.id!,
      actorUserId,
      attemptId: notificationAttemptId,
      acknowledgmentAttemptId,
      notification: "not_delivered",
      acknowledgment: "unchanged",
    });
    const first = await getContactMessage(created.id!);
    expect(first?.notificationStatus).toBe("failed");
    expect(first?.notificationAttemptId).toBeNull();
    expect(first?.acknowledgmentStatus).toBe("pending");
    expect(first?.acknowledgmentAttemptId).toBe(acknowledgmentAttemptId);
    await expect(retryContactNotification({ id: created.id!, actorUserId })).rejects.toMatchObject({
      code: "delivery_pending",
    });
    await expect(deleteContactMessage({ id: created.id!, actorUserId })).rejects.toMatchObject({
      code: "delivery_pending",
    });

    await reconcileContactDelivery({
      id: created.id!,
      actorUserId,
      attemptId: null,
      acknowledgmentAttemptId,
      notification: "unchanged",
      acknowledgment: "failed",
    });
    const second = await getContactMessage(created.id!);
    expect(second?.acknowledgmentStatus).toBe("failed");
    expect(second?.acknowledgmentAttemptId).toBeNull();
  });

  it("stores a submission without claims while the rollback freeze is active", async () => {
    const send = vi
      .spyOn(emailService, "send")
      .mockResolvedValue({ success: true, id: "test-id", provider: "mailpit" });
    await db.execute(sql`
      insert into app_settings (key, value)
      values ('configuration', jsonb_build_object('contact.deliveryFreeze', true))
      on conflict (key) do update
      set value = case
        when jsonb_typeof(app_settings.value) = 'object'
          then app_settings.value || jsonb_build_object('contact.deliveryFreeze', true)
        else jsonb_build_object('contact.deliveryFreeze', true)
      end
    `);
    try {
      const result = await submitContactMessage(
        { ...base, email: `frozen-${stamp}@${domain}` },
        submissionOptions(),
      );
      expect(result.status).toBe("stored_notification_failed");
      if (result.status !== "stored_notification_failed") throw new Error("expected frozen result");
      const id = result.id;
      if (!id) throw new Error("expected a stored contact id");
      const row = await getContactMessage(id);
      expect(row?.notificationStatus).toBe("pending");
      expect(row?.notificationError).toContain("frozen");
      expect(row?.notificationAttemptId).toBeNull();
      expect(row?.acknowledgmentStatus).toBe("disabled");
      expect(row?.acknowledgmentAttemptId).toBeNull();
      expect(send).not.toHaveBeenCalled();
      await expect(
        retryContactNotification({ id, actorUserId: await staffUserId() }),
      ).rejects.toMatchObject({ code: "delivery_pending" });
    } finally {
      await db.execute(sql`
        insert into app_settings (key, value)
        values ('configuration', jsonb_build_object('contact.deliveryFreeze', false))
        on conflict (key) do update
        set value = case
          when jsonb_typeof(app_settings.value) = 'object'
            then app_settings.value || jsonb_build_object('contact.deliveryFreeze', false)
          else jsonb_build_object('contact.deliveryFreeze', false)
        end
      `);
    }
  });

  it("clears the claim on a confirmed pre-send retry rejection", async () => {
    const [created] = await db
      .insert(contactMessages)
      .values({
        name: "Retry Fixture",
        email: `retry-confirmed-${stamp}@${domain}`,
        body: "fixture",
        status: "open",
        notificationStatus: "failed",
        acknowledgmentStatus: "disabled",
        consentVersion: CONTACT_CONSENT_VERSION,
        privacyAcceptedAt: new Date(),
      })
      .returning({ id: contactMessages.id });
    const id = created!.id;
    vi.spyOn(emailService, "send").mockRejectedValue(
      new EmailDeliveryError("provider rejected", { confirmed: true }),
    );
    expect(await retryContactNotification({ id, actorUserId: await staffUserId() })).toBe("failed");
    const row = await getContactMessage(id);
    expect(row?.notificationStatus).toBe("failed");
    expect(row?.notificationAttemptId).toBeNull();
    expect(row?.notificationError).toContain("rejected before delivery");
    const audit = await db
      .select()
      .from(adminAuditLog)
      .where(
        and(
          eq(adminAuditLog.entityId, id),
          eq(adminAuditLog.action, "contact.message.notification_retry_failed"),
        ),
      );
    expect(audit).toHaveLength(1);
  });

  it("rejects deletion while delivery is pending and rolls back deletion if audit fails", async () => {
    const [created] = await db
      .insert(contactMessages)
      .values({
        name: "Delete Fixture",
        email: `delete-${stamp}@${domain}`,
        body: "fixture",
        status: "open",
        notificationStatus: "failed",
        acknowledgmentStatus: "pending",
        consentVersion: CONTACT_CONSENT_VERSION,
        privacyAcceptedAt: new Date(),
      })
      .returning({ id: contactMessages.id });
    const id = created!.id;
    const actorUserId = await staffUserId();
    await expect(deleteContactMessage({ id, actorUserId })).rejects.toMatchObject({
      code: "delivery_pending",
    });
    await db
      .update(contactMessages)
      .set({ acknowledgmentStatus: "disabled" })
      .where(eq(contactMessages.id, id));
    await expect(
      deleteContactMessage({
        id,
        actorUserId: "00000000-0000-4000-8000-000000000001",
      }),
    ).rejects.toThrow();
    expect(await getContactMessage(id)).toBeTruthy();
    await deleteContactMessage({ id, actorUserId });
    expect(await getContactMessage(id)).toBeNull();
    const audit = await db.select().from(adminAuditLog).where(eq(adminAuditLog.entityId, id));
    expect(audit.some((row) => row.action === "contact.message.delete")).toBe(true);
  });

  it("allows deletion of a legacy row with the migration-default pending acknowledgement", async () => {
    const [created] = await db
      .insert(contactMessages)
      .values({
        name: "Legacy Delete Fixture",
        email: `legacy-delete-${stamp}@${domain}`,
        body: "fixture",
        status: "open",
        notificationStatus: "notified",
        acknowledgmentStatus: "pending",
        consentVersion: null,
        privacyAcceptedAt: null,
      })
      .returning({ id: contactMessages.id });
    const id = created!.id;
    await deleteContactMessage({ id, actorUserId: await staffUserId() });
    expect(await getContactMessage(id)).toBeNull();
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

  it("limits independently by IP and normalized email", async () => {
    const send = vi
      .spyOn(emailService, "send")
      .mockResolvedValue({ success: true, id: "test-id", provider: "mailpit" });
    try {
      for (let n = 0; n < 5; n++) {
        const result = await submitContactMessage(
          { ...base, email: `case-${stamp}@${domain}` },
          { ...submissionOptions(), ip: `198.51.100.${n + 20}` },
        );
        expect(result.status).toBe("stored");
      }
      expect(
        (
          await submitContactMessage(
            { ...base, email: `CASE-${stamp}@${domain}` },
            { ...submissionOptions(), ip: "198.51.100.99" },
          )
        ).status,
      ).toBe("dropped");
      for (let n = 0; n < 5; n++) {
        const result = await submitContactMessage(
          { ...base, email: `unique-${n}-${stamp}@${domain}` },
          { ...submissionOptions(), ip: "203.0.113.3" },
        );
        expect(result.status).toBe("stored");
      }
      expect(
        (
          await submitContactMessage(
            { ...base, email: `extra-${stamp}@${domain}` },
            { ...submissionOptions(), ip: "203.0.113.3" },
          )
        ).status,
      ).toBe("dropped");
    } finally {
      send.mockRestore();
    }
  });

  it("does not consume an email bucket when the IP is already limited", async () => {
    for (let n = 0; n < 5; n++) {
      await submitContactMessage(
        { ...base, email: `ip-limit-${n}-${stamp}@${domain}` },
        { ip: "203.0.113.98", consent: "on", consentVersion: CONTACT_CONSENT_VERSION },
      );
    }
    const victim = `victim-${stamp}@${domain}`;
    expect(
      (
        await submitContactMessage(
          { ...base, email: victim },
          { ip: "203.0.113.98", consent: "on", consentVersion: CONTACT_CONSENT_VERSION },
        )
      ).status,
    ).toBe("dropped");
    const rows = await db
      .select()
      .from(rateLimitBuckets)
      .where(eq(rateLimitBuckets.key, rateLimitKey("contact", `email:${victim}`)));
    expect(rows).toHaveLength(0);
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
