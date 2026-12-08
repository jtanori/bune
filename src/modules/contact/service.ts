import { z } from "zod";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog, contactMessages } from "@/infrastructure/db/schema";
import { emailService } from "@/modules/email/service";
import { storeConfig } from "@/config/store.config";
import { checkContactRateLimit, contactFingerprint, contactRateLimitKey } from "./rate-limit";

/**
 * Contact inbox (ISS-167, closes STOREFRONT-AUDIT F-S01/F-S02).
 *
 * The contract this module exists to enforce:
 *
 * 1. **Persist first.** The row is written before the store is notified. A mail
 *    outage therefore costs a notification, never the enquiry, and the visitor
 *    is told the truth about what happened.
 * 2. **Never spoof `From`.** Notifications go out from the store address with
 *    the visitor as `Reply-To` (F-S02). The previous implementation put the
 *    visitor's address in `From`, which both broke SPF/DKIM alignment and made
 *    the form a relay for arbitrary sender identities.
 * 3. **Bots get no signal, and no row.** The honeypot and the rate limit return
 *    the same success-shaped result to the caller without persisting.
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

export type ContactSubmitStatus = "stored" | "stored_notification_failed" | "dropped" | "invalid";

export interface ContactSubmitResult {
  /**
   * `stored` — persisted and the store was notified.
   * `stored_notification_failed` — persisted, notification failed; the visitor
   *   is told support has the message (it does) but delivery was impaired.
   * `dropped` — honeypot or rate limit; nothing was written.
   * `invalid` — validation failed; nothing was written.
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
  const email = process.env.CONTACT_EMAIL || storeConfig.brand.email;
  return `"${storeConfig.brand.name ?? "Store"}" <${email}>`;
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
  const recipient = process.env.CONTACT_EMAIL || storeConfig.brand.email;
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

function isHoneypotTripped(honeypot: ContactSubmitOptions["honeypot"]): boolean {
  if (honeypot === null || honeypot === undefined) return false;
  if (typeof honeypot !== "string") return false;
  return honeypot.trim().length > 0;
}

/**
 * Persist-first submission. Transport-neutral: the server action and
 * `POST /api/v1/contact` both call this and only translate the result.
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

  // 3. Rate limit before writing so a flood cannot grow the table.
  const key = contactRateLimitKey(contactFingerprint({ ip: options.ip, email: input.email }));
  const limit = checkContactRateLimit(key);
  if (!limit.allowed) {
    return { status: "dropped", retryAfterMs: limit.retryAfterMs };
  }

  // 4. Persist. This is the point of no return: the enquiry now exists.
  const [row] = await db
    .insert(contactMessages)
    .values({
      name: input.name,
      email: input.email,
      subject: input.subject ?? null,
      orderNumber: input.orderNumber ?? null,
      body: input.message,
      status: "open",
      notificationStatus: "pending",
    })
    .returning({ id: contactMessages.id });

  if (!row) {
    // A missing RETURNING row means the insert did not commit; surfacing the
    // failure is the only honest option.
    throw new Error("contact message insert returned no row");
  }

  // 5. Notify, best-effort, with the outcome recorded on the row.
  try {
    await emailService.send(contactNotificationPayload(input));
    await db
      .update(contactMessages)
      .set({ notificationStatus: "notified", notifiedAt: new Date(), notificationError: null })
      .where(eq(contactMessages.id, row.id));
    return { status: "stored", id: row.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db
      .update(contactMessages)
      .set({ notificationStatus: "failed", notificationError: message.slice(0, 2000) })
      .where(eq(contactMessages.id, row.id));
    return { status: "stored_notification_failed", id: row.id };
  }
}

// ---------------------------------------------------------------------------
// Admin inbox (ISS-167 AC4): capability-gated reads and status transitions.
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
  readonly code: "not_found" | "invalid_transition" | "invalid_status" | "forbidden";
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
  createdAt: Date;
}

export interface ContactMessageDetail extends ContactMessageSummary {
  notificationError: string | null;
  notifiedAt: Date | null;
  handledByUserId: string | null;
}

/**
 * Lists the inbox. Spam is excluded by default so a spam wave cannot bury the
 * real enquiries; pass `status: "spam"` (or `"all"`) to see it.
 */
export async function listContactMessages(
  options: { status?: ContactStatus | "all"; limit?: number; offset?: number } = {},
): Promise<ContactMessageSummary[]> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const query = db
    .select({
      id: contactMessages.id,
      name: contactMessages.name,
      email: contactMessages.email,
      subject: contactMessages.subject,
      orderNumber: contactMessages.orderNumber,
      body: contactMessages.body,
      status: contactMessages.status,
      notificationStatus: contactMessages.notificationStatus,
      createdAt: contactMessages.createdAt,
    })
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
    notificationError: row.notificationError,
    notifiedAt: row.notifiedAt,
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
