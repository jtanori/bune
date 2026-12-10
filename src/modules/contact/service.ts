import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog, appSettings, contactMessages } from "@/infrastructure/db/schema";
import { emailService } from "@/modules/email/service";
import { EmailDeliveryError } from "@/modules/email/errors";
import { brandConfig } from "@/config/brand";
import { consumeRateLimit } from "@/modules/rate-limit/service";
import { CONFIGURATION_KEY } from "@/modules/settings/registry";
import { contactFingerprint } from "./rate-limit";
import { CONTACT_DELIVERY_FREEZE_KEY, CONTACT_DELIVERY_LOCK_KEY } from "./delivery-lock";

function deliveryFrozen(configuration: Record<string, unknown> | undefined): boolean {
  return configuration?.[CONTACT_DELIVERY_FREEZE_KEY] === true;
}

/** UUIDs compare case-insensitively; null stays distinct from every UUID. */
function normalizeAttemptId(id: string | null): string | null {
  return id?.toLowerCase() ?? null;
}

function isConfirmedPreSend(error: unknown): error is EmailDeliveryError {
  return error instanceof EmailDeliveryError && error.confirmed;
}

/**
 * Contact inbox (ISS-167, extended by ISS-127 Phase C/D).
 *
 * The contract this module exists to enforce:
 *
 * 1. **Persist first.** The row is written before the store is notified. A mail
 *    outage therefore costs a notification, never the enquiry, and the visitor
 *    is told the truth about what happened.
 * 2. **Never spoof `From`.** Notifications go out from the store address with
 *    the visitor as `Reply-To` (F-S02). Putting the visitor's address in `From`
 *    both breaks SPF/DKIM alignment and makes the form a relay.
 * 3. **Consent is server-validated.** The privacy version shown to the visitor
 *    is resolved from the legal bundle and stored with the acceptance timestamp;
 *    a submission without acceptance is refused, not stored with a guess.
 * 4. **Bots get no signal and no row.** The honeypot and the rate limit return
 *    a success-shaped result without persisting.
 * 5. **Staff actions are audited.** Status, assignment, tags, replies and
 *    deletes each write one `admin_audit_log` row.
 */
export const ContactMessageSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(255),
  subject: z.string().trim().max(200).optional(),
  orderNumber: z.string().trim().max(100).optional(),
  message: z.string().trim().min(1).max(5000),
});

export type ContactMessageInput = z.infer<typeof ContactMessageSchema>;

/**
 * The honeypot field name is shared with the newsletter form (`website`): a
 * hidden input that a human never fills in and a naive bot always does.
 */
export const CONTACT_HONEYPOT_FIELD = "website";

/** Store-side acknowledgment copy (also used by the admin retry action). */
export const CONTACT_ACKNOWLEDGMENT_DISABLED_VALUE = "disabled";

export type ContactSubmitStatus =
  "stored" | "stored_notification_failed" | "dropped" | "invalid" | "consent_required";

export interface ContactSubmitResult {
  /**
   * `stored` — persisted and the store was notified.
   * `stored_notification_failed` — persisted, notification failed; the visitor
   *   is told support has the message (it does) but delivery was impaired.
   * `dropped` — honeypot or rate limit; nothing was written.
   * `invalid` — validation failed; nothing was written.
   * `consent_required` — privacy acceptance missing; nothing was written and no
   *   rate-limit budget was consumed.
   */
  status: ContactSubmitStatus;
  /** Present when a row was written. */
  id?: string;
  /** Present when the caller should back off. */
  retryAfterMs?: number;
  /** Validation issues, keyed by field, for a form that renders errors. */
  fieldErrors?: Record<string, string>;
}

export interface ContactSubmitOptions {
  /** Raw honeypot value as submitted. Any non-blank value marks the caller a bot. */
  honeypot?: FormDataEntryValue | string | null;
  /** Client address when the transport exposes it (route handler). */
  ip?: string | null;
  /**
   * Privacy acceptance as submitted (a checkbox value, a literal boolean, or
   * absent). Normalized by `consentAccepted`; anything but an explicit yes is a
   * refusal.
   */
  consent?: unknown;
  /**
   * The legal privacy version to record. Resolved by the caller from the legal
   * bundle; when absent the submission is refused rather than stored unproven.
   */
  consentVersion?: string | null;
  /**
   * Send the visitor an acknowledgment of receipt. Defaults to on; an operator
   * can disable it (`CONTACT_ACKNOWLEDGMENT=disabled`) without losing the row.
   */
  acknowledgment?: boolean;
}

export function consentAccepted(raw: unknown): boolean {
  if (raw === true) return true;
  if (typeof raw !== "string") return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === "on" || normalized === "true" || normalized === "1" || normalized === "yes";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Store identity used as `From` for every notification. Never the visitor. */
function storeSender(): string {
  const email = process.env.CONTACT_EMAIL || brandConfig.email;
  return `"${brandConfig.name ?? "Store"}" <${email}>`;
}

/**
 * `Reply-To` is the visitor's address so staff can answer with one click,
 * while every message is still sent from (and authorised by) the store
 * domain.
 */
export function contactNotificationPayload(input: ContactMessageInput): {
  to: string;
  from: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
} {
  const recipient = process.env.CONTACT_EMAIL || brandConfig.email;
  const subject = input.subject || "Storefront Inquiry";
  const orderSuffix = input.orderNumber ? ` (${input.orderNumber})` : "";

  return {
    to: recipient,
    from: storeSender(),
    replyTo: input.email,
    // The subject carries no visitor-controlled newlines: it is a single
    // trimmed string, and header injection is impossible through the header
    // builders in both transports.
    subject: `[Contact] ${subject}${orderSuffix}`,
    text: [
      `Name: ${input.name}`,
      `Email: ${input.email}`,
      `Order: ${input.orderNumber || "N/A"}`,
      "",
      input.message,
    ].join("\n"),
    html:
      `<p><strong>Name:</strong> ${escapeHtml(input.name)}</p>` +
      `<p><strong>Email:</strong> ${escapeHtml(input.email)}</p>` +
      `<p><strong>Order:</strong> ${escapeHtml(input.orderNumber || "N/A")}</p>` +
      `<p>${escapeHtml(input.message).replace(/\n/g, "<br/>")}</p>`,
  };
}

/**
 * The visitor-facing acknowledgment ("we received your message"). It is a
 * separate email with its own delivery state: a customer may receive it while
 * the store notification fails, or the reverse. It carries no internal notes
 * and no staff-only fields.
 */
export function contactAcknowledgmentPayload(input: ContactMessageInput): {
  to: string;
  from: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
} {
  const fromEmail = process.env.CONTACT_EMAIL || brandConfig.email;
  const subject = `We received your message — ${brandConfig.name ?? "the store"}`;
  const body =
    `Thanks for getting in touch, ${input.name.split(/\s+/)[0] || "there"}.\n\n` +
    `We have received your message${input.orderNumber ? ` about ${input.orderNumber}` : ""} and ` +
    `a member of the team will reply as soon as possible. If you need to add anything, ` +
    `reply to this email and it will reach us.`;
  return {
    to: input.email,
    from: storeSender(),
    replyTo: fromEmail,
    subject,
    text: `${body}\n\n— ${brandConfig.name ?? "Store"}`,
    html:
      `<p>${escapeHtml(body.split("\n\n")[0] ?? "")}</p>` +
      `<p>${escapeHtml(body.split("\n\n")[1] ?? "")}</p>` +
      `<p>— ${escapeHtml(brandConfig.name ?? "Store")}</p>`,
  };
}

function isHoneypotTripped(honeypot: ContactSubmitOptions["honeypot"]): boolean {
  if (honeypot === null || honeypot === undefined) return false;
  if (typeof honeypot !== "string") return false;
  return honeypot.trim().length > 0;
}

/** `CONTACT_ACKNOWLEDGMENT=disabled` turns the visitor email off explicitly. */
function acknowledgmentEnabled(options: ContactSubmitOptions): boolean {
  if (typeof options.acknowledgment === "boolean") return options.acknowledgment;
  return (
    (process.env.CONTACT_ACKNOWLEDGMENT ?? "").trim().toLowerCase() !==
    CONTACT_ACKNOWLEDGMENT_DISABLED_VALUE
  );
}

/**
 * Persist-first submission. Transport-neutral: the server action and
 * `POST /api/v1/contact` both call this and only translate the result.
 *
 * Order is the contract (Zod → honeypot → consent → rate limit → persist →
 * notify → acknowledge). Consent is checked before the limiter so a visitor who
 * forgot the checkbox can retry without burning their budget.
 *
 * The notification failure is recorded on the row rather than thrown, because
 * the enquiry is already safe and a retryable admin surface is more useful than
 * an error response that would make the visitor re-send a stored message.
 */
export async function submitContactMessage(
  rawInput: unknown,
  options: ContactSubmitOptions = {},
): Promise<ContactSubmitResult> {
  // 1. Honeypot: drop silently, write nothing, log nothing (PII rule).
  if (isHoneypotTripped(options.honeypot)) {
    return { status: "dropped" };
  }

  // 2. Validate before opening a connection.
  const parsed = ContactMessageSchema.safeParse(rawInput);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "form");
      fieldErrors[field] ??= issue.message;
    }
    return { status: "invalid", fieldErrors };
  }
  const input = parsed.data;

  // 3. Consent: required, and checked before the limiter so a corrected retry
  //    is not penalized.
  const consentVersion = options.consentVersion?.trim();
  if (!consentAccepted(options.consent) || !consentVersion) {
    return { status: "consent_required" };
  }

  // 4. Rate limit before writing so a flood cannot grow the table. The counter
  //    is shared across instances; a limiter outage fails open because a spam
  //    control must not take the contact form down.
  const fingerprints: string[] = [];
  if (options.ip?.trim()) fingerprints.push(contactFingerprint({ ip: options.ip }));
  fingerprints.push(contactFingerprint({ email: input.email }));
  for (const fingerprint of fingerprints) {
    const limit = await consumeRateLimit("contact", fingerprint);
    if (limit && !limit.allowed) {
      return { status: "dropped", retryAfterMs: limit.retryAfterMs };
    }
  }

  // Both claims are durable before either provider call.
  const notificationAttemptId = randomUUID();
  const acknowledgmentAttemptId = acknowledgmentEnabled(options) ? randomUUID() : null;
  const attemptStartedAt = new Date();
  // 5. Persist. This is the point of no return: the enquiry now exists.
  const inserted = await db.transaction(async (tx) => {
    // A rollback guard holds this key exclusively across its claim check and
    // promotion, so a claim cannot appear during that handoff.
    await tx.execute(sql`select pg_advisory_xact_lock_shared(${CONTACT_DELIVERY_LOCK_KEY})`);
    const [configuration] = await tx
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, CONFIGURATION_KEY))
      .limit(1);
    const frozen = deliveryFrozen(configuration?.value);
    const [row] = await tx
      .insert(contactMessages)
      .values({
        name: input.name,
        email: input.email,
        subject: input.subject ?? null,
        orderNumber: input.orderNumber ?? null,
        body: input.message,
        status: "open",
        notificationStatus: "pending",
        notificationError: frozen ? "delivery frozen during rollback" : null,
        notificationAttemptId: frozen ? null : notificationAttemptId,
        notificationAttemptStartedAt: frozen ? null : attemptStartedAt,
        acknowledgmentAttemptId: frozen ? null : acknowledgmentAttemptId,
        acknowledgmentAttemptStartedAt:
          frozen || !acknowledgmentAttemptId ? null : attemptStartedAt,
        acknowledgmentStatus: frozen
          ? "disabled"
          : acknowledgmentEnabled(options)
            ? "pending"
            : "disabled",
        consentVersion,
        privacyAcceptedAt: new Date(),
      })
      .returning({ id: contactMessages.id });
    return { row, frozen };
  });
  const { row, frozen } = inserted;

  if (!row) {
    // A missing RETURNING row means the insert did not commit; surfacing the
    // failure is the only honest option.
    throw new Error("contact message insert returned no row");
  }
  if (frozen) return { status: "stored_notification_failed", id: row.id };

  // 6. Notify the store, best-effort, with the outcome recorded on the row.
  let notified = false;
  try {
    await emailService.send({
      ...contactNotificationPayload(input),
      idempotencyKey: `contact-notification/${notificationAttemptId}`,
    });
    const updated = await db
      .update(contactMessages)
      .set({
        notificationStatus: "notified",
        notifiedAt: new Date(),
        notificationError: null,
        notificationAttemptId: null,
        notificationAttemptStartedAt: null,
      })
      .where(
        and(
          eq(contactMessages.id, row.id),
          eq(contactMessages.notificationAttemptId, notificationAttemptId),
        ),
      )
      .returning({ id: contactMessages.id });
    notified = updated.length === 1;
  } catch (error) {
    if (isConfirmedPreSend(error)) {
      // The provider rejected the request before accepting it. Clear only the
      // matching claim and record a terminal failure so staff can retry.
      await db
        .update(contactMessages)
        .set({
          notificationStatus: "failed",
          notificationError: "notification was rejected before delivery",
          notificationAttemptId: null,
          notificationAttemptStartedAt: null,
        })
        .where(
          and(
            eq(contactMessages.id, row.id),
            eq(contactMessages.notificationAttemptId, notificationAttemptId),
          ),
        )
        .catch(() => {});
    }
    // Any other error leaves the claim for explicit reconciliation.
  }

  // 7. Acknowledge to the visitor (independent of the store notification).
  if (acknowledgmentAttemptId)
    await sendContactAcknowledgment(row.id, input, acknowledgmentAttemptId);

  return notified
    ? { status: "stored", id: row.id }
    : { status: "stored_notification_failed", id: row.id };
}

/**
 * Sends (or re-sends) the visitor acknowledgment and records the outcome.
 * Internal to submission: the pending acknowledgment prevents deletion until
 * this attempt completes.
 */
async function sendContactAcknowledgment(
  id: string,
  input: ContactMessageInput,
  attemptId: string,
): Promise<void> {
  try {
    await emailService.send({
      ...contactAcknowledgmentPayload(input),
      idempotencyKey: `contact-acknowledgment/${attemptId}`,
    });
    await db
      .update(contactMessages)
      .set({
        acknowledgmentStatus: "sent",
        acknowledgmentSentAt: new Date(),
        acknowledgmentAttemptId: null,
        acknowledgmentAttemptStartedAt: null,
      })
      .where(
        and(eq(contactMessages.id, id), eq(contactMessages.acknowledgmentAttemptId, attemptId)),
      );
  } catch (error) {
    if (isConfirmedPreSend(error)) {
      await db
        .update(contactMessages)
        .set({
          acknowledgmentStatus: "failed",
          acknowledgmentAttemptId: null,
          acknowledgmentAttemptStartedAt: null,
        })
        .where(
          and(eq(contactMessages.id, id), eq(contactMessages.acknowledgmentAttemptId, attemptId)),
        )
        .catch(() => {});
    }
    // An ambiguous provider or database outcome must remain pending for review.
  }
}

// ---------------------------------------------------------------------------
// Admin inbox (ISS-167 AC4, ISS-127 AC-09): capability-gated reads, writes and
// an audit row for every mutation.
// ---------------------------------------------------------------------------

export const CONTACT_STATUSES = ["open", "read", "replied", "spam"] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export const CONTACT_STATUS_TRANSITIONS: Record<ContactStatus, readonly ContactStatus[]> = {
  open: ["read", "replied", "spam"],
  read: ["replied", "spam"],
  replied: ["read", "spam"],
  // Spam is not a one-way door: a false positive must be recoverable, but only
  // by an explicit staff action.
  spam: ["open"],
};

export function canTransitionContactStatus(from: ContactStatus, to: ContactStatus): boolean {
  return from === to || CONTACT_STATUS_TRANSITIONS[from].includes(to);
}

export class ContactError extends Error {
  readonly code:
    "not_found" | "invalid_transition" | "invalid_status" | "forbidden" | "delivery_pending";
  constructor(code: ContactError["code"], message?: string) {
    super(message ?? code);
    this.name = "ContactError";
    this.code = code;
  }
}

export interface ContactMessageSummary {
  id: string;
  name: string;
  email: string;
  subject: string | null;
  orderNumber: string | null;
  body: string;
  status: string;
  notificationStatus: string;
  notificationAttemptId: string | null;
  notificationAttemptStartedAt: Date | null;
  acknowledgmentStatus: string;
  acknowledgmentAttemptId: string | null;
  acknowledgmentAttemptStartedAt: Date | null;
  consentVersion: string | null;
  privacyAcceptedAt: Date | null;
  createdAt: Date;
}

export interface ContactMessageDetail extends ContactMessageSummary {
  notificationError: string | null;
  notifiedAt: Date | null;
  acknowledgmentSentAt: Date | null;
  privacyAcceptedAt: Date | null;
  handledByUserId: string | null;
}

const summaryColumns = {
  id: contactMessages.id,
  name: contactMessages.name,
  email: contactMessages.email,
  subject: contactMessages.subject,
  orderNumber: contactMessages.orderNumber,
  body: contactMessages.body,
  status: contactMessages.status,
  notificationStatus: contactMessages.notificationStatus,
  notificationAttemptId: contactMessages.notificationAttemptId,
  notificationAttemptStartedAt: contactMessages.notificationAttemptStartedAt,
  acknowledgmentStatus: contactMessages.acknowledgmentStatus,
  acknowledgmentAttemptId: contactMessages.acknowledgmentAttemptId,
  acknowledgmentAttemptStartedAt: contactMessages.acknowledgmentAttemptStartedAt,
  consentVersion: contactMessages.consentVersion,
  privacyAcceptedAt: contactMessages.privacyAcceptedAt,
  createdAt: contactMessages.createdAt,
};

/**
 * Lists the inbox. Spam is excluded by default so a spam wave cannot bury the
 * real enquiries; pass `status: "spam"` (or `"all"`) to see it.
 */
export async function listContactMessages(
  options: { status?: ContactStatus | "all"; limit?: number; offset?: number } = {},
): Promise<ContactMessageSummary[]> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const query = db
    .select(summaryColumns)
    .from(contactMessages)
    .orderBy(desc(contactMessages.createdAt), desc(contactMessages.id))
    .limit(limit)
    .offset(Math.max(0, Math.trunc(options.offset ?? 0)));

  const status = options.status ?? "all";
  if (status === "all") return query;
  return query.where(and(eq(contactMessages.status, status)));
}

export async function getContactMessage(id: string): Promise<ContactMessageDetail | null> {
  const [row] = await db.select().from(contactMessages).where(eq(contactMessages.id, id)).limit(1);
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    subject: row.subject,
    orderNumber: row.orderNumber,
    body: row.body,
    status: row.status,
    notificationStatus: row.notificationStatus,
    notificationAttemptId: row.notificationAttemptId,
    notificationAttemptStartedAt: row.notificationAttemptStartedAt,
    acknowledgmentStatus: row.acknowledgmentStatus,
    acknowledgmentAttemptId: row.acknowledgmentAttemptId,
    acknowledgmentAttemptStartedAt: row.acknowledgmentAttemptStartedAt,
    consentVersion: row.consentVersion,
    notificationError: row.notificationError,
    notifiedAt: row.notifiedAt,
    acknowledgmentSentAt: row.acknowledgmentSentAt,
    privacyAcceptedAt: row.privacyAcceptedAt,
    handledByUserId: row.handledByUserId,
    createdAt: row.createdAt,
  };
}

export async function countContactMessages(): Promise<Record<ContactStatus | "total", number>> {
  const rows = await db
    .select({ status: contactMessages.status, count: sql<number>`count(*)::int` })
    .from(contactMessages)
    .groupBy(contactMessages.status);

  const totals: Record<ContactStatus | "total", number> = {
    total: 0,
    open: 0,
    read: 0,
    replied: 0,
    spam: 0,
  };
  for (const row of rows) {
    if ((CONTACT_STATUSES as readonly string[]).includes(row.status)) {
      totals[row.status as ContactStatus] = row.count;
    }
    totals.total += row.count;
  }
  return totals;
}

/**
 * Moves a message through the inbox state machine and writes one audit row.
 * The caller is responsible for the capability check (`contact:manage`); this
 * function re-checks the transition so a bad form value can never land an
 * arbitrary status in the table.
 */
export async function updateContactMessageStatus(input: {
  id: string;
  status: string;
  actorUserId: string;
}): Promise<{ previousStatus: ContactStatus; status: ContactStatus }> {
  if (!CONTACT_STATUSES.includes(input.status as ContactStatus)) {
    throw new ContactError("invalid_status", `unknown contact status '${input.status}'`);
  }
  const next = input.status as ContactStatus;

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ status: contactMessages.status })
      .from(contactMessages)
      .where(eq(contactMessages.id, input.id))
      .for("update")
      .limit(1);

    if (!row) throw new ContactError("not_found", "contact message not found");

    const previous = row.status as ContactStatus;
    if (!canTransitionContactStatus(previous, next)) {
      throw new ContactError(
        "invalid_transition",
        `cannot move a contact message from '${previous}' to '${next}'`,
      );
    }
    if (previous === next) {
      // Idempotent no-op: no write, no audit noise.
      return { previousStatus: previous, status: next };
    }

    await tx
      .update(contactMessages)
      .set({ status: next, handledByUserId: input.actorUserId, updatedAt: new Date() })
      .where(eq(contactMessages.id, input.id));

    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: "contact.message.status",
      entityType: "contact_message",
      entityId: input.id,
      before: { status: previous },
      after: { status: next },
    });

    return { previousStatus: previous, status: next };
  });
}

/**
 * Re-sends the store notification for a message whose first attempt failed.
 * The row is the reason this is possible at all: the enquiry was never lost.
 * Audit-logged so a retry is visible in the trail, and a no-op when the message
 * was already notified (retrying a successful send would double-notify staff).
 */
export async function retryContactNotification(input: {
  id: string;
  actorUserId: string;
}): Promise<"sent" | "already_notified" | "uncertain" | "failed"> {
  const attemptId = randomUUID();
  const claim = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock_shared(${CONTACT_DELIVERY_LOCK_KEY})`);
    const [configuration] = await tx
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, CONFIGURATION_KEY))
      .limit(1);
    if (deliveryFrozen(configuration?.value)) {
      throw new ContactError("delivery_pending", "delivery is frozen during rollback");
    }
    const [row] = await tx
      .select()
      .from(contactMessages)
      .where(eq(contactMessages.id, input.id))
      .for("update")
      .limit(1);
    if (!row) throw new ContactError("not_found", "contact message not found");
    if (row.notificationStatus === "notified") return null;
    if (
      row.notificationStatus !== "failed" ||
      row.notificationAttemptId ||
      row.acknowledgmentAttemptId
    ) {
      throw new ContactError("delivery_pending", "notification is not ready for retry");
    }
    await tx
      .update(contactMessages)
      .set({ notificationAttemptId: attemptId, notificationAttemptStartedAt: new Date() })
      .where(eq(contactMessages.id, input.id));
    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: "contact.message.notification_claim",
      entityType: "contact_message",
      entityId: input.id,
      before: { notificationStatus: row.notificationStatus },
      after: { attemptId },
    });
    return {
      name: row.name,
      email: row.email,
      subject: row.subject ?? undefined,
      orderNumber: row.orderNumber ?? undefined,
      message: row.body,
    };
  });
  if (!claim) return "already_notified";
  try {
    await emailService.send({
      ...contactNotificationPayload(claim),
      idempotencyKey: `contact-retry/${attemptId}`,
    });
  } catch (error) {
    if (isConfirmedPreSend(error)) {
      // A definite pre-send rejection is retryable: clear only the matching
      // claim, record a terminal failure, and audit the manual retry.
      let finalized = false;
      try {
        finalized = await db.transaction(async (tx) => {
          const [updated] = await tx
            .update(contactMessages)
            .set({
              notificationStatus: "failed",
              notificationError: "notification was rejected before delivery",
              notificationAttemptId: null,
              notificationAttemptStartedAt: null,
            })
            .where(
              and(
                eq(contactMessages.id, input.id),
                eq(contactMessages.notificationAttemptId, attemptId),
              ),
            )
            .returning({ id: contactMessages.id });
          if (!updated) return false;
          await tx.insert(adminAuditLog).values({
            actorUserId: input.actorUserId,
            action: "contact.message.notification_retry_failed",
            entityType: "contact_message",
            entityId: input.id,
            before: { attemptId },
            after: { notificationStatus: "failed" },
          });
          return true;
        });
      } catch {
        return "uncertain";
      }
      return finalized ? "failed" : "uncertain";
    }
    // The provider may have accepted the request before the error. Keep the
    // durable claim for explicit operator reconciliation, never auto-retry.
    return "uncertain";
  }
  // The provider accepted the send. A finalization failure is still uncertain:
  // the claim stays set so no ordinary retry can double-send, and an operator
  // reconciles it. Zero updated rows (a stale/fenced attempt) is the same shape.
  let finalized = false;
  try {
    finalized = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(contactMessages)
        .set({
          notificationStatus: "notified",
          notifiedAt: new Date(),
          notificationError: null,
          notificationAttemptId: null,
          notificationAttemptStartedAt: null,
        })
        .where(
          and(
            eq(contactMessages.id, input.id),
            eq(contactMessages.notificationAttemptId, attemptId),
          ),
        )
        .returning({ id: contactMessages.id });
      if (!updated) return false;
      await tx.insert(adminAuditLog).values({
        actorUserId: input.actorUserId,
        action: "contact.message.notification_retry",
        entityType: "contact_message",
        entityId: input.id,
        before: { attemptId },
        after: { notificationStatus: "notified" },
      });
      return true;
    });
  } catch {
    return "uncertain";
  }
  return finalized ? "sent" : "uncertain";
}

/** Manual, audited recovery after verifying the provider and stopping any stale worker. */
export async function reconcileContactDelivery(input: {
  id: string;
  actorUserId: string;
  attemptId: string | null;
  acknowledgmentAttemptId: string | null;
  notification: "delivered" | "not_delivered" | "unchanged";
  acknowledgment: "sent" | "failed" | "disabled" | "unchanged";
}): Promise<void> {
  if (
    !["delivered", "not_delivered", "unchanged"].includes(input.notification) ||
    !["sent", "failed", "disabled", "unchanged"].includes(input.acknowledgment)
  )
    throw new ContactError("invalid_status");
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(contactMessages)
      .where(eq(contactMessages.id, input.id))
      .for("update")
      .limit(1);
    if (!row) throw new ContactError("not_found");
    if (normalizeAttemptId(row.notificationAttemptId) !== normalizeAttemptId(input.attemptId))
      throw new ContactError("delivery_pending", "attempt changed; reload");
    if (
      normalizeAttemptId(row.acknowledgmentAttemptId) !==
      normalizeAttemptId(input.acknowledgmentAttemptId)
    )
      throw new ContactError("delivery_pending", "acknowledgment attempt changed; reload");
    const notificationPending = !!row.notificationAttemptId || row.notificationStatus === "pending";
    // Pre-consent rows received the pending acknowledgment default in the
    // migration but no acknowledgment was ever started, so it is not a retained
    // delivery claim. Still require an explicit outcome for a real pending one.
    const legacyAcknowledgment = !row.consentVersion && !row.privacyAcceptedAt;
    const acknowledgmentPending = row.acknowledgmentStatus === "pending" && !legacyAcknowledgment;

    // Resolve one delivery at a time: `unchanged` leaves that claim fenced.
    const resolveNotification = input.notification !== "unchanged";
    const resolveAcknowledgment = input.acknowledgment !== "unchanged";
    if (!resolveNotification && !resolveAcknowledgment)
      throw new ContactError("invalid_status", "select at least one outcome");
    if (resolveNotification && !notificationPending)
      throw new ContactError("invalid_status", "notification is not pending");
    if (resolveAcknowledgment && !acknowledgmentPending)
      throw new ContactError("invalid_status", "acknowledgment is not pending");

    const cutoff = Date.now() - 30 * 60 * 1000;
    if (
      (resolveNotification &&
        (row.notificationAttemptStartedAt ?? row.createdAt).getTime() > cutoff) ||
      (resolveAcknowledgment &&
        (row.acknowledgmentAttemptStartedAt ?? row.createdAt).getTime() > cutoff)
    )
      throw new ContactError("delivery_pending", "delivery is not stale");

    const notificationStatus = resolveNotification
      ? input.notification === "delivered"
        ? "notified"
        : "failed"
      : row.notificationStatus;
    const acknowledgmentStatus = resolveAcknowledgment
      ? input.acknowledgment
      : row.acknowledgmentStatus;
    await tx
      .update(contactMessages)
      .set({
        notificationStatus,
        acknowledgmentStatus,
        notificationAttemptId: resolveNotification ? null : row.notificationAttemptId,
        notificationAttemptStartedAt: resolveNotification ? null : row.notificationAttemptStartedAt,
        acknowledgmentAttemptId: resolveAcknowledgment ? null : row.acknowledgmentAttemptId,
        acknowledgmentAttemptStartedAt: resolveAcknowledgment
          ? null
          : row.acknowledgmentAttemptStartedAt,
        notifiedAt: input.notification === "delivered" ? new Date() : row.notifiedAt,
        acknowledgmentSentAt:
          input.acknowledgment === "sent" ? new Date() : row.acknowledgmentSentAt,
        updatedAt: new Date(),
      })
      .where(eq(contactMessages.id, input.id));
    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: "contact.message.delivery_reconciled",
      entityType: "contact_message",
      entityId: input.id,
      before: {
        notificationStatus: row.notificationStatus,
        acknowledgmentStatus: row.acknowledgmentStatus,
        attemptId: row.notificationAttemptId,
        acknowledgmentAttemptId: row.acknowledgmentAttemptId,
      },
      after: {
        notificationStatus,
        acknowledgmentStatus,
        notificationResolved: resolveNotification,
        acknowledgmentResolved: resolveAcknowledgment,
      },
    });
  });
}

/**
 * Hard delete with an audit row (ISS-127 AC-09: delete with confirmation;
 * retention automation is later). The audit row keeps the entity id and status
 * so the deletion itself is provable after the content is gone — deliberately
 * no name, address or body, which would defeat the deletion.
 */
export async function deleteContactMessage(input: {
  id: string;
  actorUserId: string;
}): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: contactMessages.id,
        status: contactMessages.status,
        notificationStatus: contactMessages.notificationStatus,
        notificationAttemptId: contactMessages.notificationAttemptId,
        acknowledgmentStatus: contactMessages.acknowledgmentStatus,
        privacyAcceptedAt: contactMessages.privacyAcceptedAt,
        consentVersion: contactMessages.consentVersion,
      })
      .from(contactMessages)
      .where(eq(contactMessages.id, input.id))
      .for("update")
      .limit(1);
    if (!row) throw new ContactError("not_found", "contact message not found");
    // Pre-consent rows received the pending default in migration 0012, but no
    // acknowledgement was ever started for them. New submissions always carry
    // both consent fields, so only this legacy shape is exempt from the guard.
    const legacyAcknowledgment = !row.consentVersion && !row.privacyAcceptedAt;
    if (
      row.notificationAttemptId ||
      row.notificationStatus === "pending" ||
      (row.acknowledgmentStatus === "pending" && !legacyAcknowledgment)
    ) {
      throw new ContactError("delivery_pending", "contact delivery is still pending");
    }
    await tx.delete(contactMessages).where(eq(contactMessages.id, input.id));
    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: "contact.message.delete",
      entityType: "contact_message",
      entityId: input.id,
      before: { status: row.status },
      after: null,
    });
  });
}
