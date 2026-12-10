import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import {
  adminAuditLog,
  appSettings,
  contactMessageReplies,
  contactMessageTags,
  contactMessages,
  users,
} from "@/infrastructure/db/schema";
import { searchPattern } from "@/lib/pagination";
import { isStaff } from "@/modules/auth/permissions";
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
    | "not_found"
    | "invalid_transition"
    | "invalid_status"
    | "invalid_input"
    | "forbidden"
    | "delivery_pending"
    | "delivery_failed";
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
  assignedToUserId: string | null;
  firstRepliedAt: Date | null;
  createdAt: Date;
}

export interface ContactReply {
  id: string;
  messageId: string;
  authorUserId: string | null;
  authorEmail: string | null;
  body: string;
  isInternalNote: boolean;
  sentAt: Date | null;
  providerMessageId: string | null;
  createdAt: Date;
}

export interface ContactMessageDetail extends ContactMessageSummary {
  notificationError: string | null;
  notifiedAt: Date | null;
  acknowledgmentSentAt: Date | null;
  handledByUserId: string | null;
  replies: ContactReply[];
  tags: string[];
}

export interface ContactListOptions {
  status?: ContactStatus | "all";
  /** Free-text search over name, email, subject, body, and order number. */
  q?: string;
  /** A staff user id, or `unassigned`. */
  assignedTo?: string | "unassigned";
  tag?: string;
  /** ISO date (`YYYY-MM-DD`), inclusive. */
  from?: string;
  to?: string;
  sort?: "newest" | "oldest";
  limit?: number;
  offset?: number;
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
  assignedToUserId: contactMessages.assignedToUserId,
  firstRepliedAt: contactMessages.firstRepliedAt,
  createdAt: contactMessages.createdAt,
};

function dateBoundary(value: string | undefined, endOfDay: boolean): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function contactConditions(options: ContactListOptions): SQL[] {
  const conditions: SQL[] = [];
  const status = options.status ?? "all";
  if (status !== "all") conditions.push(eq(contactMessages.status, status));

  const q = options.q?.trim();
  if (q) {
    const pattern = searchPattern(q);
    conditions.push(
      or(
        ilike(contactMessages.name, pattern),
        ilike(contactMessages.email, pattern),
        ilike(contactMessages.subject, pattern),
        ilike(contactMessages.body, pattern),
        ilike(sql`coalesce(${contactMessages.orderNumber}, '')`, pattern),
      )!,
    );
  }

  if (options.assignedTo === "unassigned") {
    conditions.push(sql`${contactMessages.assignedToUserId} is null`);
  } else if (options.assignedTo) {
    conditions.push(eq(contactMessages.assignedToUserId, options.assignedTo));
  }

  if (options.tag) {
    conditions.push(
      sql`exists (select 1 from contact_message_tags t where t.message_id = ${contactMessages.id} and t.tag = ${options.tag})`,
    );
  }

  const from = dateBoundary(options.from, false);
  const to = dateBoundary(options.to, true);
  if (from) conditions.push(gte(contactMessages.createdAt, from));
  if (to) conditions.push(lte(contactMessages.createdAt, to));
  return conditions;
}

/**
 * Lists the inbox. Spam is excluded by default so a spam wave cannot bury the
 * real enquiries; pass `status: "spam"` (or `"all"`) to see it.
 */
export async function listContactMessages(
  options: ContactListOptions = {},
): Promise<ContactMessageSummary[]> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const order =
    options.sort === "oldest"
      ? [asc(contactMessages.createdAt), asc(contactMessages.id)]
      : [desc(contactMessages.createdAt), desc(contactMessages.id)];

  return db
    .select(summaryColumns)
    .from(contactMessages)
    .where(and(...contactConditions(options)))
    .orderBy(...order)
    .limit(limit)
    .offset(Math.max(0, Math.trunc(options.offset ?? 0)));
}

/** Total for the current filters; the status tabs use `countContactMessages`. */
export async function countFilteredContactMessages(
  options: ContactListOptions = {},
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(contactMessages)
    .where(and(...contactConditions(options)));
  return Number(row?.count ?? 0);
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
    assignedToUserId: row.assignedToUserId,
    firstRepliedAt: row.firstRepliedAt,
    replies: [],
    tags: [],
    createdAt: row.createdAt,
  };
}

/** Detail view with the staff thread and tags (ISS-175). */
export async function getContactMessageDetail(id: string): Promise<ContactMessageDetail | null> {
  const message = await getContactMessage(id);
  if (!message) return null;

  const [replies, tagRows] = await Promise.all([
    db
      .select({
        id: contactMessageReplies.id,
        messageId: contactMessageReplies.messageId,
        authorUserId: contactMessageReplies.authorUserId,
        authorEmail: users.email,
        body: contactMessageReplies.body,
        isInternalNote: contactMessageReplies.isInternalNote,
        sentAt: contactMessageReplies.sentAt,
        providerMessageId: contactMessageReplies.providerMessageId,
        createdAt: contactMessageReplies.createdAt,
      })
      .from(contactMessageReplies)
      .leftJoin(users, eq(users.id, contactMessageReplies.authorUserId))
      .where(eq(contactMessageReplies.messageId, id))
      .orderBy(asc(contactMessageReplies.createdAt), asc(contactMessageReplies.id)),
    db
      .select({ tag: contactMessageTags.tag })
      .from(contactMessageTags)
      .where(eq(contactMessageTags.messageId, id))
      .orderBy(asc(contactMessageTags.tag)),
  ]);

  return { ...message, replies, tags: tagRows.map((row) => row.tag) };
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

function normalizeStaffBody(raw: string): string {
  const body = raw.trim();
  if (!body) throw new ContactError("invalid_input", "message body is required");
  if (body.length > 5000) throw new ContactError("invalid_input", "message body is too long");
  return body;
}

/** Staff assignees are admins/owners; collaborators never receive contact PII. */
export async function listAssignableStaff(): Promise<Array<{ id: string; email: string }>> {
  return db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(and(inArray(users.role, ["admin", "owner"]), eq(users.isActive, true)))
    .orderBy(asc(users.email));
}

export async function listContactTags(): Promise<string[]> {
  const rows = await db
    .select({ tag: contactMessageTags.tag })
    .from(contactMessageTags)
    .groupBy(contactMessageTags.tag)
    .orderBy(asc(contactMessageTags.tag));
  return rows.map((row) => row.tag);
}

/**
 * Emails the visitor and records the reply. The reply is inserted only after the
 * provider accepts, so a failed send is visible as an error rather than a
 * phantom thread entry; internal notes use `addContactInternalNote` and never
 * touch the email transport.
 */
export async function replyToContactMessage(input: {
  id: string;
  actorUserId: string;
  body: string;
}): Promise<ContactReply> {
  const body = normalizeStaffBody(input.body);
  const message = await getContactMessage(input.id);
  if (!message) throw new ContactError("not_found", "contact message not found");
  if (message.status === "spam") {
    throw new ContactError("invalid_transition", "move the message out of spam before replying");
  }

  const replyId = randomUUID();
  const subject = `Re: ${(message.subject ?? "your message").replace(/[\r\n]+/g, " ")}`;
  let providerMessageId: string;
  try {
    const sent = await emailService.send({
      to: message.email,
      from: storeSender(),
      replyTo: process.env.CONTACT_EMAIL || brandConfig.email,
      subject,
      text: body,
      html: `<p>${escapeHtml(body).replace(/\n/g, "<br/>")}</p>`,
      idempotencyKey: `contact-reply/${replyId}`,
    });
    providerMessageId = sent.id;
  } catch {
    throw new ContactError("delivery_failed", "the reply could not be delivered");
  }

  return db.transaction(async (tx) => {
    const now = new Date();
    const [reply] = await tx
      .insert(contactMessageReplies)
      .values({
        id: replyId,
        messageId: message.id,
        authorUserId: input.actorUserId,
        body,
        isInternalNote: false,
        sentAt: now,
        providerMessageId,
      })
      .returning();
    await tx
      .update(contactMessages)
      .set({
        status: "replied",
        handledByUserId: input.actorUserId,
        firstRepliedAt: message.firstRepliedAt ?? now,
        updatedAt: now,
      })
      .where(eq(contactMessages.id, message.id));
    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: "contact.message.reply",
      entityType: "contact_message",
      entityId: message.id,
      before: null,
      after: { replyId, providerMessageId },
    });
    return {
      id: reply!.id,
      messageId: reply!.messageId,
      authorUserId: reply!.authorUserId,
      authorEmail: null,
      body: reply!.body,
      isInternalNote: reply!.isInternalNote,
      sentAt: reply!.sentAt,
      providerMessageId: reply!.providerMessageId,
      createdAt: reply!.createdAt,
    };
  });
}

/** Internal note: persisted and audited, never emailed. */
export async function addContactInternalNote(input: {
  id: string;
  actorUserId: string;
  body: string;
}): Promise<ContactReply> {
  const body = normalizeStaffBody(input.body);
  return db.transaction(async (tx) => {
    const [message] = await tx
      .select({ id: contactMessages.id })
      .from(contactMessages)
      .where(eq(contactMessages.id, input.id))
      .limit(1);
    if (!message) throw new ContactError("not_found", "contact message not found");
    const [reply] = await tx
      .insert(contactMessageReplies)
      .values({
        messageId: input.id,
        authorUserId: input.actorUserId,
        body,
        isInternalNote: true,
        sentAt: null,
      })
      .returning();
    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: "contact.message.note",
      entityType: "contact_message",
      entityId: input.id,
      before: null,
      after: { noteId: reply!.id },
    });
    return {
      id: reply!.id,
      messageId: reply!.messageId,
      authorUserId: reply!.authorUserId,
      authorEmail: null,
      body: reply!.body,
      isInternalNote: reply!.isInternalNote,
      sentAt: reply!.sentAt,
      providerMessageId: reply!.providerMessageId,
      createdAt: reply!.createdAt,
    };
  });
}

export async function assignContactMessage(input: {
  id: string;
  actorUserId: string;
  assigneeUserId: string | null;
}): Promise<void> {
  if (input.assigneeUserId) {
    const [assignee] = await db
      .select({ id: users.id, role: users.role, isActive: users.isActive })
      .from(users)
      .where(eq(users.id, input.assigneeUserId))
      .limit(1);
    if (!assignee || !assignee.isActive || !isStaff(assignee.role)) {
      throw new ContactError("invalid_input", "assignee must be an active admin or owner");
    }
  }

  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ assignedToUserId: contactMessages.assignedToUserId })
      .from(contactMessages)
      .where(eq(contactMessages.id, input.id))
      .for("update")
      .limit(1);
    if (!row) throw new ContactError("not_found", "contact message not found");
    if (row.assignedToUserId === input.assigneeUserId) return;
    await tx
      .update(contactMessages)
      .set({ assignedToUserId: input.assigneeUserId, updatedAt: new Date() })
      .where(eq(contactMessages.id, input.id));
    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: "contact.message.assign",
      entityType: "contact_message",
      entityId: input.id,
      before: { assignedToUserId: row.assignedToUserId },
      after: { assignedToUserId: input.assigneeUserId },
    });
  });
}

export async function setContactMessageTags(input: {
  id: string;
  actorUserId: string;
  tags: readonly string[];
}): Promise<string[]> {
  const normalized = Array.from(
    new Set(
      input.tags
        .map((tag) => tag.trim().toLowerCase())
        .filter((tag) => tag.length > 0),
    ),
  );
  if (normalized.length > 20) {
    throw new ContactError("invalid_input", "at most 20 tags are allowed");
  }
  if (normalized.some((tag) => tag.length > 50)) {
    throw new ContactError("invalid_input", "a tag is too long");
  }

  return db.transaction(async (tx) => {
    const [message] = await tx
      .select({ id: contactMessages.id })
      .from(contactMessages)
      .where(eq(contactMessages.id, input.id))
      .limit(1);
    if (!message) throw new ContactError("not_found", "contact message not found");

    const before = await tx
      .select({ tag: contactMessageTags.tag })
      .from(contactMessageTags)
      .where(eq(contactMessageTags.messageId, input.id));
    const beforeTags = before.map((row) => row.tag).sort();
    const next = [...normalized].sort();
    const removed = beforeTags.filter((tag) => !next.includes(tag));
    const added = next.filter((tag) => !beforeTags.includes(tag));

    if (removed.length > 0) {
      await tx
        .delete(contactMessageTags)
        .where(
          and(
            eq(contactMessageTags.messageId, input.id),
            inArray(contactMessageTags.tag, removed),
          ),
        );
    }
    if (added.length > 0) {
      await tx
        .insert(contactMessageTags)
        .values(added.map((tag) => ({ messageId: input.id, tag })));
    }
    if (removed.length > 0 || added.length > 0) {
      await tx.insert(adminAuditLog).values({
        actorUserId: input.actorUserId,
        action: "contact.message.tags",
        entityType: "contact_message",
        entityId: input.id,
        before: { tags: beforeTags },
        after: { tags: next },
      });
    }
    return next;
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

export interface ContactExportRow extends ContactMessageSummary {
  assigneeEmail: string | null;
  tags: string[];
}

/** Filter-preserving export rows. The route streams these as CSV. */
export async function listContactExportRows(
  options: ContactListOptions = {},
): Promise<ContactExportRow[]> {
  const order =
    options.sort === "oldest"
      ? [asc(contactMessages.createdAt), asc(contactMessages.id)]
      : [desc(contactMessages.createdAt), desc(contactMessages.id)];
  const rows = await db
    .select({ ...summaryColumns, assigneeEmail: users.email })
    .from(contactMessages)
    .leftJoin(users, eq(users.id, contactMessages.assignedToUserId))
    .where(and(...contactConditions(options)))
    .orderBy(...order)
    .limit(10_000);

  const ids = rows.map((row) => row.id);
  const tagRows =
    ids.length === 0
      ? []
      : await db
          .select({ messageId: contactMessageTags.messageId, tag: contactMessageTags.tag })
          .from(contactMessageTags)
          .where(inArray(contactMessageTags.messageId, ids))
          .orderBy(asc(contactMessageTags.tag));
  const tagsByMessage = new Map<string, string[]>();
  for (const row of tagRows) {
    const list = tagsByMessage.get(row.messageId) ?? [];
    list.push(row.tag);
    tagsByMessage.set(row.messageId, list);
  }

  return rows.map((row) => ({
    ...row,
    assigneeEmail: row.assigneeEmail ?? null,
    tags: tagsByMessage.get(row.id) ?? [],
  }));
}

function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Stable header and column order for the filtered contact export. */
export function serializeContactCsv(rows: readonly ContactExportRow[]): string {
  const header = [
    "id",
    "created_at",
    "status",
    "name",
    "email",
    "subject",
    "order_number",
    "assigned_to",
    "first_replied_at",
    "consent_version",
    "tags",
  ];
  const lines = rows.map((row) =>
    [
      row.id,
      row.createdAt.toISOString(),
      row.status,
      row.name,
      row.email,
      row.subject ?? "",
      row.orderNumber ?? "",
      row.assigneeEmail ?? "",
      row.firstRepliedAt?.toISOString() ?? "",
      row.consentVersion ?? "",
      row.tags.join("|"),
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\n") + "\n";
}

export type ContactBulkAction = "read" | "spam" | "open" | "delete";

/**
 * Applies one bulk action to the selected messages. Each row uses the same
 * audited single-row path, so a mixed selection reports how many were skipped
 * (illegal transition, missing row, or retained delivery claim) rather than
 * silently pretending every row changed.
 */
export async function bulkUpdateContactMessages(input: {
  ids: readonly string[];
  action: ContactBulkAction;
  actorUserId: string;
}): Promise<{ updated: number; skipped: number }> {
  const ids = Array.from(new Set(input.ids.map((id) => id.trim()).filter(Boolean))).slice(0, 100);
  let updated = 0;
  let skipped = 0;
  for (const id of ids) {
    try {
      if (input.action === "delete") {
        await deleteContactMessage({ id, actorUserId: input.actorUserId });
      } else {
        await updateContactMessageStatus({
          id,
          status: input.action,
          actorUserId: input.actorUserId,
        });
      }
      updated += 1;
    } catch (error) {
      if (error instanceof ContactError) {
        skipped += 1;
        continue;
      }
      throw error;
    }
  }
  return { updated, skipped };
}
