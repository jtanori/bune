import { and, asc, desc, eq, inArray, lte, or, sql } from "drizzle-orm";
import { db, type Database } from "@/infrastructure/db/client";
import {
  accountDeletionRequests,
  adminAuditLog,
  bookings,
  deliverables,
  newsletterSubscribers,
  orderAddresses,
  orders,
  payments,
  sessions,
  users,
} from "@/infrastructure/db/schema";
import type { JobHandler } from "@/modules/jobs/worker";
import { jobService } from "@/modules/jobs/service";
import { storageService } from "@/modules/storage/service";
import { verifyPasswordScrypt } from "@/modules/identity/auth-session";
import { verifyTOTPCode } from "@/modules/identity/totp";

/**
 * Account deletion lifecycle (ISS-163 / ADR-043).
 *
 * The request is durable and cancellable for 30 days. Execution keeps the
 * pseudonymous `users` row and every financial total/line-item snapshot, but
 * removes direct identifiers. Deleting the user row would detach orders and
 * bookings through `ON DELETE SET NULL` and make the financial record harder to
 * account for, so the row is scrubbed in place instead.
 */

export const ACCOUNT_DELETION_STATUSES = [
  "scheduled",
  "executing",
  "completed",
  "cancelled",
  "blocked",
] as const;
export type AccountDeletionStatus = (typeof ACCOUNT_DELETION_STATUSES)[number];

export const ACTIVE_ACCOUNT_DELETION_STATUSES = [
  "scheduled",
  "executing",
  "blocked",
] as const satisfies readonly AccountDeletionStatus[];

export const DELETION_GRACE_DAYS = 30;
const DELETION_CONFIRMATION = "DELETE";

export type DeletionBlocker = "open_order" | "upcoming_booking";
/** Reasons a deletion can be paused, including a mid-flight role change. */
export type AccountDeletionBlockReason = DeletionBlocker | "staff_account";

export type AccountDeletionErrorCode =
  | "not_found"
  | "staff_account"
  | "already_scheduled"
  | "confirmation_required"
  | "blocked"
  | "not_cancellable"
  | "reauth_failed"
  | "not_due";

export class AccountDeletionError extends Error {
  readonly code: AccountDeletionErrorCode;
  readonly blocker?: AccountDeletionBlockReason;

  constructor(code: AccountDeletionErrorCode, message: string, blocker?: DeletionBlocker) {
    super(message);
    this.name = "AccountDeletionError";
    this.code = code;
    this.blocker = blocker;
  }
}

export type AccountDeletionRow = typeof accountDeletionRequests.$inferSelect;

const BLOCKING_ORDER_STATUSES = ["pending_payment", "paid", "processing", "shipped"] as const;
const BLOCKING_BOOKING_STATUSES = ["pending", "confirmed"] as const;

/**
 * Pure blocker rule, unit-testable without a database. A live order or an
 * upcoming/ongoing booking must be resolved before the account can be deleted.
 */
export function findDeletionBlocker(input: {
  orders: ReadonlyArray<{ status: string }>;
  bookings: ReadonlyArray<{ status: string; scheduledStartAt: Date; scheduledEndAt: Date }>;
  now: Date;
}): DeletionBlocker | null {
  if (
    input.orders.some((order) =>
      (BLOCKING_ORDER_STATUSES as readonly string[]).includes(order.status),
    )
  ) {
    return "open_order";
  }
  if (
    input.bookings.some(
      (booking) =>
        (BLOCKING_BOOKING_STATUSES as readonly string[]).includes(booking.status) &&
        booking.scheduledEndAt.getTime() >= input.now.getTime(),
    )
  ) {
    return "upcoming_booking";
  }
  return null;
}

export function isActiveAccountDeletionStatus(status: string): boolean {
  return (ACTIVE_ACCOUNT_DELETION_STATUSES as readonly string[]).includes(status);
}

/** The single active request for a user, if one exists. */
export async function getActiveAccountDeletion(
  userId: string,
  database: Database = db,
): Promise<AccountDeletionRow | null> {
  const [row] = await database
    .select()
    .from(accountDeletionRequests)
    .where(
      and(
        eq(accountDeletionRequests.userId, userId),
        inArray(accountDeletionRequests.status, [...ACTIVE_ACCOUNT_DELETION_STATUSES]),
      ),
    )
    .orderBy(desc(accountDeletionRequests.createdAt))
    .limit(1);
  return row ?? null;
}

export interface RequestAccountDeletionInput {
  userId: string;
  confirmation: string;
  now?: Date;
  database?: Database;
}

/**
 * Creates a scheduled deletion after checking the user row, role, duplicate
 * request, and commerce blockers under a user-row lock.
 */
export async function requestAccountDeletion(
  input: RequestAccountDeletionInput,
): Promise<AccountDeletionRow> {
  if (input.confirmation !== DELETION_CONFIRMATION) {
    throw new AccountDeletionError(
      "confirmation_required",
      `Type ${DELETION_CONFIRMATION} to confirm account deletion`,
    );
  }

  const now = input.now ?? new Date();
  const scheduledFor = new Date(now.getTime() + DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000);
  const database = input.database ?? db;

  return database.transaction(async (tx) => {
    const [user] = await tx
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1)
      .for("update");
    if (!user) throw new AccountDeletionError("not_found", "Account not found");
    if (user.role !== "customer") {
      throw new AccountDeletionError(
        "staff_account",
        "Staff accounts require an owner-approved deletion request",
      );
    }

    const [existing] = await tx
      .select({ id: accountDeletionRequests.id })
      .from(accountDeletionRequests)
      .where(
        and(
          eq(accountDeletionRequests.userId, input.userId),
          inArray(accountDeletionRequests.status, [...ACTIVE_ACCOUNT_DELETION_STATUSES]),
        ),
      )
      .limit(1);
    if (existing) {
      throw new AccountDeletionError("already_scheduled", "A deletion request is already active");
    }

    const orderRows = await tx
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.userId, input.userId));
    const bookingRows = await tx
      .select({
        status: bookings.status,
        scheduledStartAt: bookings.scheduledStartAt,
        scheduledEndAt: bookings.scheduledEndAt,
      })
      .from(bookings)
      .where(eq(bookings.userId, input.userId));
    const blocker = findDeletionBlocker({ orders: orderRows, bookings: bookingRows, now });
    if (blocker) {
      throw new AccountDeletionError(
        "blocked",
        blocker === "open_order"
          ? "An order is still open; resolve it before deleting the account"
          : "An upcoming booking must be completed or cancelled first",
        blocker,
      );
    }

    const [created] = await tx
      .insert(accountDeletionRequests)
      .values({ userId: input.userId, status: "scheduled", scheduledFor })
      .returning();
    if (!created) throw new Error("Failed to create deletion request");

    await tx.insert(adminAuditLog).values({
      actorUserId: input.userId,
      action: "privacy.deletion_requested",
      entityType: "account_deletion_request",
      entityId: created.id,
      before: null,
      after: { scheduledFor: scheduledFor.toISOString() },
    });

    return created;
  });
}

/** Cancels a scheduled or blocked request during the grace period. */
export async function cancelAccountDeletion(input: {
  userId: string;
  now?: Date;
  database?: Database;
}): Promise<AccountDeletionRow> {
  const now = input.now ?? new Date();
  const database = input.database ?? db;

  return database.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(accountDeletionRequests)
      .where(
        and(
          eq(accountDeletionRequests.userId, input.userId),
          inArray(accountDeletionRequests.status, [...ACTIVE_ACCOUNT_DELETION_STATUSES]),
        ),
      )
      .orderBy(desc(accountDeletionRequests.createdAt))
      .limit(1)
      .for("update");
    if (!current) throw new AccountDeletionError("not_found", "No active deletion request");
    if (current.status === "executing" || current.status === "completed") {
      throw new AccountDeletionError("not_cancellable", "This deletion can no longer be cancelled");
    }

    const [cancelled] = await tx
      .update(accountDeletionRequests)
      .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
      .where(eq(accountDeletionRequests.id, current.id))
      .returning();
    if (!cancelled) throw new Error("Failed to cancel deletion request");

    await tx.insert(adminAuditLog).values({
      actorUserId: input.userId,
      action: "privacy.deletion_cancelled",
      entityType: "account_deletion_request",
      entityId: current.id,
      before: { status: current.status },
      after: { status: "cancelled" },
    });

    return cancelled;
  });
}

/**
 * Re-authenticates before a deletion request. Password verification uses the
 * same scrypt verifier as login (accepting legacy hashes); TOTP is required when
 * the account enabled it. A generic failure avoids a password/TOTP oracle.
 */
export async function verifyDeletionReauthentication(input: {
  userId: string;
  password: string;
  totpCode?: string | null;
  database?: Database;
}): Promise<void> {
  const database = input.database ?? db;
  const [user] = await database
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
      mfaEnabled: users.mfaEnabled,
      mfaSecret: users.mfaSecret,
    })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);
  if (!user) throw new AccountDeletionError("not_found", "Account not found");
  if (!user.passwordHash || !verifyPasswordScrypt(input.password ?? "", user.passwordHash)) {
    throw new AccountDeletionError("reauth_failed", "Re-authentication failed");
  }
  if (user.mfaEnabled) {
    const code = input.totpCode?.trim() ?? "";
    if (!code || !user.mfaSecret || !verifyTOTPCode(user.mfaSecret, code)) {
      throw new AccountDeletionError("reauth_failed", "Re-authentication failed");
    }
  }
}

export interface AccountDeletionStorage {
  deleteFile(key: string): Promise<void>;
}

const defaultStorage: AccountDeletionStorage = {
  deleteFile: (key) => storageService.deleteFile(key),
};

export type AccountDeletionExecutionStatus = "completed" | "cancelled" | "blocked" | "not_due";

export interface AccountDeletionExecutionResult {
  status: AccountDeletionExecutionStatus;
  blocker?: AccountDeletionBlockReason;
  counts?: {
    orders: number;
    bookings: number;
    deliverables: number;
    newsletterUnsubscribed: boolean;
  };
}

/**
 * Executes one due deletion. Files are removed first so a storage failure leaves
 * the request scheduled for a retry; the DB anonymization is one transaction, so
 * a crash cannot leave a half-scrubbed account.
 *
 * Idempotent: a completed/cancelled request is a no-op, and a concurrent run
 * blocks on the request row and then observes the terminal state.
 */
export async function executeAccountDeletion(input: {
  requestId: string;
  now?: Date;
  force?: boolean;
  database?: Database;
  storage?: AccountDeletionStorage;
}): Promise<AccountDeletionExecutionResult> {
  const now = input.now ?? new Date();
  const database = input.database ?? db;
  const storage = input.storage ?? defaultStorage;

  const prepared = await database.transaction(async (tx) => {
    const [request] = await tx
      .select()
      .from(accountDeletionRequests)
      .where(eq(accountDeletionRequests.id, input.requestId))
      .limit(1)
      .for("update");
    if (!request) throw new AccountDeletionError("not_found", "Deletion request not found");
    if (request.status === "completed") return { terminal: "completed" as const };
    if (request.status === "cancelled") return { terminal: "cancelled" as const };
    if (!input.force && request.scheduledFor.getTime() > now.getTime()) {
      return { terminal: "not_due" as const };
    }

    const [user] = await tx
      .select({ id: users.id, email: users.email, role: users.role })
      .from(users)
      .where(eq(users.id, request.userId))
      .limit(1)
      .for("update");
    if (!user) throw new AccountDeletionError("not_found", "Account not found");

    const orderRows = await tx
      .select({ id: orders.id, status: orders.status })
      .from(orders)
      .where(eq(orders.userId, request.userId));
    const bookingRows = await tx
      .select({
        id: bookings.id,
        status: bookings.status,
        scheduledStartAt: bookings.scheduledStartAt,
        scheduledEndAt: bookings.scheduledEndAt,
      })
      .from(bookings)
      .where(eq(bookings.userId, request.userId));
    const blocker = findDeletionBlocker({ orders: orderRows, bookings: bookingRows, now });
    if (blocker) {
      await tx
        .update(accountDeletionRequests)
        .set({ status: "blocked", blockedReason: blocker, updatedAt: now })
        .where(eq(accountDeletionRequests.id, request.id));
      await tx.insert(adminAuditLog).values({
        actorUserId: null,
        action: "privacy.deletion_blocked",
        entityType: "account_deletion_request",
        entityId: request.id,
        before: { status: request.status },
        after: { status: "blocked", blocker },
      });
      return { terminal: "blocked" as const, blocker };
    }

    const deliverableRows = await tx
      .select({ id: deliverables.id, storagePath: deliverables.storagePath })
      .from(deliverables)
      .where(eq(deliverables.userId, request.userId));

    // Prevent new authenticated checkout/session work from starting while the
    // files are removed. The final transaction still re-checks the rows.
    await tx
      .update(users)
      .set({ isActive: false, updatedAt: now })
      .where(eq(users.id, request.userId));
    await tx
      .update(accountDeletionRequests)
      .set({ status: "executing", updatedAt: now })
      .where(eq(accountDeletionRequests.id, request.id));

    return {
      user,
      deliverablePaths: deliverableRows.map((row) => row.storagePath),
    };
  });

  if ("terminal" in prepared) {
    switch (prepared.terminal) {
      case "blocked":
        return { status: "blocked", blocker: prepared.blocker };
      case "completed":
      case "cancelled":
      case "not_due":
        return { status: prepared.terminal };
    }
  }

  // Storage removal is outside the transaction and idempotent (S3 delete). If it
  // fails, the request stays `executing` and the job retry re-runs the whole
  // operation; the terminal transaction below is the only commit point.
  for (const path of prepared.deliverablePaths) {
    await storage.deleteFile(path);
  }

  return database.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: accountDeletionRequests.status })
      .from(accountDeletionRequests)
      .where(eq(accountDeletionRequests.id, input.requestId))
      .limit(1)
      .for("update");
    if (current?.status === "completed") return { status: "completed" as const };
    if (current?.status === "cancelled") return { status: "cancelled" as const };

    const [user] = await tx
      .select({ id: users.id, email: users.email, role: users.role })
      .from(users)
      .where(eq(users.id, prepared.user.id))
      .limit(1)
      .for("update");
    if (!user) throw new AccountDeletionError("not_found", "Account not found");

    // Re-check after the storage wait: a role change or a late order/booking
    // must not be anonymized out from under an owner. On a block, restore the
    // account so the subject can resolve the blocker.
    const lateOrderRows = await tx
      .select({ id: orders.id, status: orders.status })
      .from(orders)
      .where(eq(orders.userId, user.id));
    const lateBookingRows = await tx
      .select({
        status: bookings.status,
        scheduledStartAt: bookings.scheduledStartAt,
        scheduledEndAt: bookings.scheduledEndAt,
      })
      .from(bookings)
      .where(eq(bookings.userId, user.id));
    const lateBlocker: AccountDeletionBlockReason | null =
      user.role !== "customer"
        ? "staff_account"
        : findDeletionBlocker({ orders: lateOrderRows, bookings: lateBookingRows, now });
    if (lateBlocker) {
      await tx
        .update(accountDeletionRequests)
        .set({ status: "blocked", blockedReason: lateBlocker, updatedAt: now })
        .where(eq(accountDeletionRequests.id, input.requestId));
      await tx.update(users).set({ isActive: true, updatedAt: now }).where(eq(users.id, user.id));
      await tx.insert(adminAuditLog).values({
        actorUserId: null,
        action: "privacy.deletion_blocked",
        entityType: "account_deletion_request",
        entityId: input.requestId,
        before: { status: "executing" },
        after: { status: "blocked", blocker: lateBlocker },
      });
      return { status: "blocked" as const, blocker: lateBlocker };
    }

    const orderIds = lateOrderRows.map((row) => row.id);
    const deliverableRows = await tx
      .select({ id: deliverables.id })
      .from(deliverables)
      .where(eq(deliverables.userId, user.id));

    const pseudonym = `deleted+${user.id}@invalid`;
    await tx
      .update(users)
      .set({
        email: pseudonym,
        passwordHash: null,
        mfaSecret: null,
        mfaEnabled: false,
        isActive: false,
        updatedAt: now,
      })
      .where(eq(users.id, user.id));

    await tx.delete(sessions).where(eq(sessions.userId, user.id));

    if (orderIds.length > 0) {
      await tx
        .update(orders)
        .set({ guestEmail: null, metadata: {}, updatedAt: now })
        .where(inArray(orders.id, orderIds));
      await tx
        .update(orderAddresses)
        .set({
          fullName: "Deleted customer",
          line1: "REDACTED",
          line2: null,
          city: "REDACTED",
          state: "REDACTED",
          postalCode: "00000",
        })
        .where(inArray(orderAddresses.orderId, orderIds));
      await tx.update(payments).set({ payload: {} }).where(inArray(payments.orderId, orderIds));
    }

    await tx
      .update(bookings)
      .set({
        customerName: null,
        customerEmail: null,
        customerNotes: null,
        collaboratorNotes: null,
        meetingRoomName: null,
        meetingUrl: null,
        voiceOnlyUrl: null,
        cancelReason: null,
        updatedAt: now,
      })
      .where(eq(bookings.userId, user.id));

    await tx
      .update(deliverables)
      .set({ userId: null, metadata: { anonymized: true } })
      .where(eq(deliverables.userId, user.id));

    const newsletter = await tx
      .update(newsletterSubscribers)
      .set({ status: "unsubscribed", unsubscribedAt: now, updatedAt: now })
      .where(
        and(
          sql`lower(${newsletterSubscribers.email}) = lower(${user.email})`,
          eq(newsletterSubscribers.status, "subscribed"),
        ),
      )
      .returning({ id: newsletterSubscribers.id });

    const [completed] = await tx
      .update(accountDeletionRequests)
      .set({
        status: "completed",
        completedAt: now,
        blockedReason: null,
        updatedAt: now,
      })
      .where(eq(accountDeletionRequests.id, input.requestId))
      .returning();
    if (!completed) throw new Error("Failed to complete deletion request");

    await tx.insert(adminAuditLog).values({
      actorUserId: null,
      action: "privacy.account_anonymized",
      entityType: "account_deletion_request",
      entityId: input.requestId,
      before: { status: "executing" },
      after: {
        orders: orderIds.length,
        bookings: lateBookingRows.length,
        deliverables: deliverableRows.length,
        newsletterUnsubscribed: newsletter.length > 0,
      },
    });

    return {
      status: "completed" as const,
      counts: {
        orders: orderIds.length,
        bookings: lateBookingRows.length,
        deliverables: deliverableRows.length,
        newsletterUnsubscribed: newsletter.length > 0,
      },
    };
  });
}

/** Daily sweep safety net for requests whose delayed job was lost. */
export async function executeDueAccountDeletions(
  input: {
    now?: Date;
    limit?: number;
    database?: Database;
    storage?: AccountDeletionStorage;
  } = {},
): Promise<
  Array<{ requestId: string; status: AccountDeletionExecutionStatus | "failed"; error?: string }>
> {
  const now = input.now ?? new Date();
  const database = input.database ?? db;
  const due = await database
    .select({ id: accountDeletionRequests.id })
    .from(accountDeletionRequests)
    .where(
      or(
        and(
          eq(accountDeletionRequests.status, "scheduled"),
          lte(accountDeletionRequests.scheduledFor, now),
        ),
        // A crashed execution can leave the row `executing`; reclaim it after
        // an hour so a lost job is not stranded.
        and(
          eq(accountDeletionRequests.status, "executing"),
          lte(accountDeletionRequests.updatedAt, new Date(now.getTime() - 60 * 60 * 1000)),
        ),
      ),
    )
    .orderBy(asc(accountDeletionRequests.scheduledFor))
    .limit(input.limit ?? 25);

  const results: Array<{
    requestId: string;
    status: AccountDeletionExecutionStatus | "failed";
    error?: string;
  }> = [];
  for (const row of due) {
    try {
      const result = await executeAccountDeletion({
        requestId: row.id,
        now,
        database,
        storage: input.storage,
      });
      results.push({ requestId: row.id, status: result.status });
    } catch (error) {
      results.push({
        requestId: row.id,
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return results;
}

/**
 * Enqueues the delayed execution job. The daily sweep remains the safety net, so
 * a queue outage does not fail the already-durable request; the failure is
 * recorded as an audit event instead of being silently swallowed.
 */
export async function enqueueAccountDeletionJob(
  row: Pick<AccountDeletionRow, "id" | "userId" | "scheduledFor">,
): Promise<void> {
  const delaySeconds = Math.max(0, Math.ceil((row.scheduledFor.getTime() - Date.now()) / 1000));
  try {
    await jobService.enqueue(
      "privacy",
      "account_deletion_execute",
      { requestId: row.id },
      { delaySeconds, maxAttempts: 10 },
    );
  } catch {
    try {
      await db.insert(adminAuditLog).values({
        actorUserId: null,
        action: "privacy.deletion_enqueue_failed",
        entityType: "account_deletion_request",
        entityId: row.id,
        before: null,
        after: { fallback: "due_sweep" },
      });
    } catch {
      // The request row is durable; the sweep still finds it. Nothing else to do
      // here without making the subject's successful request look like a failure.
    }
  }
}

/** Worker handler for the `privacy` queue. */
export const accountDeletionHandler: JobHandler = async (payload) => {
  const requestId = typeof payload.requestId === "string" ? payload.requestId : null;
  if (requestId) {
    const result = await executeAccountDeletion({ requestId });
    return { result };
  }
  const results = await executeDueAccountDeletions();
  return { processed: results.length, results };
};
