import { and, desc, eq, inArray, lt, sql, type SQL } from "drizzle-orm";
import { db, type Database } from "@/infrastructure/db/client";
import { adminAuditLog, privacyLegalHolds, privacyRequests } from "@/infrastructure/db/schema";
import { addBusinessDays } from "./business-days";

/**
 * Data-subject (ARCO) request domain (ISS-163 / ADR-043).
 *
 * The row is the record of truth. Email is transport, not storage: the inbox
 * keeps the address the requester used, the lifecycle timestamps, the response
 * summary, and an audit trail. Nothing here logs request details.
 */

export const PRIVACY_REQUEST_TYPES = [
  "access",
  "rectification",
  "cancellation",
  "opposition",
] as const;
export type PrivacyRequestType = (typeof PRIVACY_REQUEST_TYPES)[number];

export const PRIVACY_REQUEST_STATUSES = [
  "received",
  "in_review",
  "awaiting_subject",
  "resolved",
  "rejected",
  "cancelled",
] as const;
export type PrivacyRequestStatus = (typeof PRIVACY_REQUEST_STATUSES)[number];

export const ACTIVE_PRIVACY_REQUEST_STATUSES = [
  "received",
  "in_review",
  "awaiting_subject",
] as const satisfies readonly PrivacyRequestStatus[];

export const PRIVACY_REQUEST_CHANNELS = ["account", "email", "admin"] as const;
export type PrivacyRequestChannel = (typeof PRIVACY_REQUEST_CHANNELS)[number];

/**
 * Allowed status transitions. Terminal states have no outgoing edges, so a
 * resolved request cannot be silently reopened; a new request is the record for
 * a new matter.
 */
export const PRIVACY_REQUEST_TRANSITIONS: Record<
  PrivacyRequestStatus,
  readonly PrivacyRequestStatus[]
> = {
  received: ["in_review", "rejected", "cancelled"],
  in_review: ["awaiting_subject", "resolved", "rejected", "cancelled"],
  awaiting_subject: ["in_review", "resolved", "rejected", "cancelled"],
  resolved: [],
  rejected: [],
  cancelled: [],
};

export type PrivacyRequestErrorCode =
  | "invalid_type"
  | "invalid_channel"
  | "invalid_email"
  | "invalid_details"
  | "not_found"
  | "invalid_transition"
  | "response_required"
  | "invalid_hold";

export class PrivacyRequestError extends Error {
  readonly code: PrivacyRequestErrorCode;

  constructor(code: PrivacyRequestErrorCode, message: string) {
    super(message);
    this.name = "PrivacyRequestError";
    this.code = code;
  }
}

export type PrivacyRequestRow = typeof privacyRequests.$inferSelect;
export type PrivacyLegalHoldRow = typeof privacyLegalHolds.$inferSelect;

const MAX_DETAILS_LENGTH = 5_000;
const MAX_REASON_LENGTH = 2_000;
const RESPONSE_BUSINESS_DAYS = 20;
const EXECUTION_BUSINESS_DAYS = 15;

export function isPrivacyRequestType(value: string): value is PrivacyRequestType {
  return (PRIVACY_REQUEST_TYPES as readonly string[]).includes(value);
}

export function isPrivacyRequestStatus(value: string): value is PrivacyRequestStatus {
  return (PRIVACY_REQUEST_STATUSES as readonly string[]).includes(value);
}

export function isActivePrivacyRequestStatus(status: string): boolean {
  return (ACTIVE_PRIVACY_REQUEST_STATUSES as readonly string[]).includes(status);
}

export function canTransitionPrivacyRequest(
  from: PrivacyRequestStatus,
  to: PrivacyRequestStatus,
): boolean {
  return PRIVACY_REQUEST_TRANSITIONS[from].includes(to);
}

function normalizeEmail(value: string): string {
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new PrivacyRequestError("invalid_email", "A valid subject email is required");
  }
  return email;
}

function normalizeDetails(value: string | null | undefined): string | null {
  if (value == null) return null;
  const details = value.trim();
  if (details.length > MAX_DETAILS_LENGTH) {
    throw new PrivacyRequestError(
      "invalid_details",
      `Request details must be at most ${MAX_DETAILS_LENGTH} characters`,
    );
  }
  return details.length > 0 ? details : null;
}

export interface CreatePrivacyRequestInput {
  type: PrivacyRequestType;
  channel?: PrivacyRequestChannel;
  subjectEmail: string;
  details?: string | null;
  /** Set only when the request came from an authenticated account. */
  userId?: string | null;
  /** Actor recorded in the audit row; defaults to `userId` for self-service. */
  actorUserId?: string | null;
  now?: Date;
  database?: Database;
}

/**
 * Creates an ARCO request and its audit row in one transaction.
 *
 * Due dates are computed from `now`: 20 business days to respond, then 15
 * business days to execute. The execution date is an anchor, not a promise that
 * a mail provider delivered anything.
 */
export async function createPrivacyRequest(
  input: CreatePrivacyRequestInput,
): Promise<PrivacyRequestRow> {
  if (!isPrivacyRequestType(input.type)) {
    throw new PrivacyRequestError("invalid_type", "Unknown privacy request type");
  }
  const channel = input.channel ?? "account";
  if (!(PRIVACY_REQUEST_CHANNELS as readonly string[]).includes(channel)) {
    throw new PrivacyRequestError("invalid_channel", "Unknown privacy request channel");
  }

  const subjectEmail = normalizeEmail(input.subjectEmail);
  const details = normalizeDetails(input.details);
  const now = input.now ?? new Date();
  const responseDueAt = addBusinessDays(now, RESPONSE_BUSINESS_DAYS);
  const executionDueAt = addBusinessDays(responseDueAt, EXECUTION_BUSINESS_DAYS);
  const database = input.database ?? db;

  return database.transaction(async (tx) => {
    const [created] = await tx
      .insert(privacyRequests)
      .values({
        userId: input.userId ?? null,
        type: input.type,
        status: "received",
        channel,
        subjectEmail,
        details,
        responseDueAt,
        executionDueAt,
      })
      .returning();
    if (!created) throw new Error("Failed to create privacy request");

    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId ?? input.userId ?? null,
      action: "privacy.request_created",
      entityType: "privacy_request",
      entityId: created.id,
      // Deliberately no email or request body: the audit log records the event,
      // not a second copy of the personal data.
      before: null,
      after: { type: created.type, status: created.status, channel: created.channel },
    });

    return created;
  });
}

export interface ListPrivacyRequestsInput {
  status?: PrivacyRequestStatus | "open" | "all";
  type?: PrivacyRequestType | "all";
  limit?: number;
  offset?: number;
}

/** Lists the inbox work list, newest first. `open` means the three active states. */
export async function listPrivacyRequests(
  input: ListPrivacyRequestsInput = {},
  database: Database = db,
): Promise<PrivacyRequestRow[]> {
  const status = input.status ?? "open";
  const conditions: SQL[] = [];
  if (status !== "all") {
    conditions.push(
      status === "open"
        ? inArray(privacyRequests.status, [...ACTIVE_PRIVACY_REQUEST_STATUSES])
        : eq(privacyRequests.status, status),
    );
  }
  if (input.type && input.type !== "all") {
    conditions.push(eq(privacyRequests.type, input.type));
  }

  return database
    .select()
    .from(privacyRequests)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(privacyRequests.createdAt), desc(privacyRequests.id))
    .limit(input.limit ?? 25)
    .offset(input.offset ?? 0);
}

export interface PrivacyRequestTotals {
  received: number;
  in_review: number;
  awaiting_subject: number;
  resolved: number;
  rejected: number;
  cancelled: number;
  open: number;
  overdue: number;
  total: number;
}

/** Counts every status for the inbox tabs plus active requests past due. */
export async function countPrivacyRequests(
  now: Date = new Date(),
  database: Database = db,
): Promise<PrivacyRequestTotals> {
  const [grouped, overdueRows] = await Promise.all([
    database
      .select({ status: privacyRequests.status, count: sql<number>`count(*)::int` })
      .from(privacyRequests)
      .groupBy(privacyRequests.status),
    database
      .select({ count: sql<number>`count(*)::int` })
      .from(privacyRequests)
      .where(
        and(
          inArray(privacyRequests.status, [...ACTIVE_PRIVACY_REQUEST_STATUSES]),
          lt(privacyRequests.responseDueAt, now),
        ),
      ),
  ]);

  const totals: PrivacyRequestTotals = {
    received: 0,
    in_review: 0,
    awaiting_subject: 0,
    resolved: 0,
    rejected: 0,
    cancelled: 0,
    open: 0,
    overdue: overdueRows[0]?.count ?? 0,
    total: 0,
  };
  for (const row of grouped) {
    if (isPrivacyRequestStatus(row.status)) totals[row.status] = row.count;
    totals.total += row.count;
  }
  totals.open = totals.received + totals.in_review + totals.awaiting_subject;
  return totals;
}

/** The account holder's own request list (headless API). */
export async function listUserPrivacyRequests(
  userId: string,
  database: Database = db,
): Promise<PrivacyRequestRow[]> {
  return database
    .select()
    .from(privacyRequests)
    .where(eq(privacyRequests.userId, userId))
    .orderBy(desc(privacyRequests.createdAt), desc(privacyRequests.id));
}

export interface UpdatePrivacyRequestInput {
  id: string;
  status: PrivacyRequestStatus;
  actorUserId: string;
  responseSummary?: string | null;
  /** Explicit assignment; when omitted, moving to review claims the request. */
  handledByUserId?: string | null;
  now?: Date;
  database?: Database;
}

/**
 * Applies one inbox transition, enforcing the state machine and writing the
 * audit row. Resolving or rejecting requires a response summary: closing a
 * statutory request without a record of what was answered is not a valid state.
 */
export async function updatePrivacyRequest(
  input: UpdatePrivacyRequestInput,
): Promise<PrivacyRequestRow> {
  if (!isPrivacyRequestStatus(input.status)) {
    throw new PrivacyRequestError("invalid_transition", "Unknown privacy request status");
  }

  const now = input.now ?? new Date();
  const database = input.database ?? db;

  return database.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(privacyRequests)
      .where(eq(privacyRequests.id, input.id))
      .limit(1)
      .for("update");
    if (!current) {
      throw new PrivacyRequestError("not_found", "Privacy request not found");
    }

    const from = current.status;
    if (!isPrivacyRequestStatus(from) || !canTransitionPrivacyRequest(from, input.status)) {
      throw new PrivacyRequestError(
        "invalid_transition",
        `Cannot move a request from '${from}' to '${input.status}'`,
      );
    }

    const summary = input.responseSummary?.trim() ?? "";
    if ((input.status === "resolved" || input.status === "rejected") && summary.length === 0) {
      throw new PrivacyRequestError(
        "response_required",
        "A response summary is required to resolve or reject a request",
      );
    }

    const update: Partial<typeof privacyRequests.$inferInsert> = {
      status: input.status,
      updatedAt: now,
      handledByUserId:
        input.handledByUserId !== undefined
          ? input.handledByUserId
          : (current.handledByUserId ?? (input.status === "in_review" ? input.actorUserId : null)),
    };

    // A note can accompany any transition (for example the reason a deadline
    // moved), but only a terminal decision stamps `responded_at`/`closed_at`.
    // An intermediate move must not look like the statutory answer.
    if (summary.length > 0) {
      update.responseSummary = summary.slice(0, MAX_DETAILS_LENGTH);
    }
    if (input.status === "resolved" || input.status === "rejected") {
      update.respondedAt = now;
      update.closedAt = now;
    }
    if (input.status === "cancelled") {
      update.closedAt = now;
    }

    const [updated] = await tx
      .update(privacyRequests)
      .set(update)
      .where(eq(privacyRequests.id, input.id))
      .returning();
    if (!updated) throw new Error("Failed to update privacy request");

    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: "privacy.request_updated",
      entityType: "privacy_request",
      entityId: updated.id,
      before: { status: current.status, handledByUserId: current.handledByUserId },
      after: { status: updated.status, handledByUserId: updated.handledByUserId },
    });

    return updated;
  });
}

export interface PlaceLegalHoldInput {
  entityType: string;
  entityId: string;
  reason: string;
  actorUserId: string;
  database?: Database;
}

/** Places a retention/anonymization hold. Holds are released, never deleted. */
export async function placeLegalHold(input: PlaceLegalHoldInput): Promise<PrivacyLegalHoldRow> {
  const entityType = input.entityType.trim();
  const entityId = input.entityId.trim();
  const reason = input.reason.trim();
  if (!entityType || entityType.length > 50 || !entityId || entityId.length > 255) {
    throw new PrivacyRequestError("invalid_hold", "A valid entity type and id are required");
  }
  if (!reason || reason.length > MAX_REASON_LENGTH) {
    throw new PrivacyRequestError(
      "invalid_hold",
      `A hold reason of at most ${MAX_REASON_LENGTH} characters is required`,
    );
  }

  const database = input.database ?? db;
  return database.transaction(async (tx) => {
    // Serialize with the elevated audit purge so the purge cannot delete a
    // row after this hold's eligibility check.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('privacy.audit_purge'))`);
    if (entityType === "admin_audit_log") {
      const [auditRow] = await tx
        .select({ id: adminAuditLog.id })
        .from(adminAuditLog)
        .where(eq(adminAuditLog.id, entityId))
        .limit(1);
      if (!auditRow) {
        throw new PrivacyRequestError("invalid_hold", "Audit row not found");
      }
    }
    const [created] = await tx
      .insert(privacyLegalHolds)
      .values({
        entityType,
        entityId,
        reason,
        placedByUserId: input.actorUserId,
      })
      .returning();
    if (!created) throw new Error("Failed to create legal hold");

    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: "privacy.legal_hold_placed",
      entityType,
      entityId,
      before: null,
      after: { holdId: created.id },
    });

    return created;
  });
}

export async function releaseLegalHold(input: {
  id: string;
  actorUserId: string;
  database?: Database;
}): Promise<PrivacyLegalHoldRow> {
  const database = input.database ?? db;
  return database.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('privacy.audit_purge'))`);
    const [updated] = await tx
      .update(privacyLegalHolds)
      .set({ releasedAt: new Date() })
      .where(and(eq(privacyLegalHolds.id, input.id), sql`${privacyLegalHolds.releasedAt} is null`))
      .returning();
    if (!updated) {
      throw new PrivacyRequestError("not_found", "Active legal hold not found");
    }

    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: "privacy.legal_hold_released",
      entityType: updated.entityType,
      entityId: updated.entityId,
      before: { holdId: updated.id },
      after: { releasedAt: updated.releasedAt?.toISOString() ?? null },
    });

    return updated;
  });
}

export async function hasActiveLegalHold(
  entityType: string,
  entityId: string,
  database: Database = db,
): Promise<boolean> {
  // Normalize exactly like `placeLegalHold`, so a padded lookup resolves the
  // same hold the caller created instead of silently returning false.
  const [hold] = await database
    .select({ id: privacyLegalHolds.id })
    .from(privacyLegalHolds)
    .where(
      and(
        eq(privacyLegalHolds.entityType, entityType.trim()),
        eq(privacyLegalHolds.entityId, entityId.trim()),
        sql`${privacyLegalHolds.releasedAt} is null`,
      ),
    )
    .limit(1);
  return Boolean(hold);
}
