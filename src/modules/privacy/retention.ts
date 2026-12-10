import { and, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db, type Database } from "@/infrastructure/db/client";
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
} from "@/infrastructure/db/schema";
import type { JobHandler } from "@/modules/jobs/worker";
import { jobService } from "@/modules/jobs/service";
import { storageService } from "@/modules/storage/service";

/**
 * Retention policy and purge jobs (ISS-163 / ADR-043).
 *
 * Dry-run is the default; `RETENTION_MODE=enforce` is an explicit operator
 * decision. Every run is batched and idempotent, and an active
 * `privacy_legal_holds` row excludes its entity from anonymization/deletion.
 * Financial totals and line-item snapshots survive order anonymization.
 */

export const RETENTION_POLICY = {
  /** Days after session expiry. */
  sessions: 30,
  /** Days after a job reaches a terminal state. */
  jobs: 90,
  /** Days after a provider webhook is processed. */
  webhookEvents: 90,
  /** Days after a privacy request is closed. */
  privacyRequests: 5 * 365,
  /** Days after an account-deletion request is closed. */
  accountDeletionRequests: 5 * 365,
  /** Days after order creation (fiscal retention). */
  orders: 5 * 365,
  /** Days after a booking ends. */
  bookings: 2 * 365,
  /** Days after a deliverable is generated. */
  deliverables: 2 * 365,
  /** Days after a contact message is created. */
  contactMessages: 2 * 365,
  /** Days after an email token expires. */
  emailTokens: 30,
  /** Days after an audit row is created. */
  audit: 2 * 365,
} as const;

export type RetentionMode = "dry_run" | "enforce";
export type RetentionTable = keyof typeof RETENTION_POLICY | "rateLimitBuckets";

export interface RetentionTableResult {
  due: number;
  applied: number;
  skipped: number;
  note?: string;
}

export interface RetentionRunResult {
  mode: RetentionMode;
  ranAt: string;
  batchSize: number;
  tables: Partial<Record<RetentionTable, RetentionTableResult>>;
  auditWritten?: boolean;
}

export function retentionMode(
  env: Record<string, string | undefined> = process.env,
): RetentionMode {
  return env.RETENTION_MODE === "enforce" ? "enforce" : "dry_run";
}

/**
 * Audit rows are append-only by trigger, so their purge is a separate elevated
 * maintenance action. The operator CLI reads `RETENTION_AUDIT_PURGE`; the daily
 * job never sets it. `runRetention` defaults to no audit purge.
 */
export function retentionAuditPurgeEnabled(env: Record<string, string | undefined>): boolean {
  return env.RETENTION_AUDIT_PURGE === "1" || env.RETENTION_AUDIT_PURGE === "true";
}

function daysAgo(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

function key(type: string, id: string): string {
  return `${type}:${id}`;
}

interface RunRetentionInput {
  mode?: RetentionMode;
  now?: Date;
  batchSize?: number;
  database?: Database;
  storage?: { deleteFile(key: string): Promise<void> };
  /**
   * Elevated maintenance opt-in for the audited purge. Defaults to
   * `RETENTION_AUDIT_PURGE`; the daily job never sets it.
   */
  auditPurge?: boolean;
}

/** Runs one retention pass; dry-run counts without mutating. */
export async function runRetention(input: RunRetentionInput = {}): Promise<RetentionRunResult> {
  const mode = input.mode ?? retentionMode();
  const now = input.now ?? new Date();
  const configuredBatch = Number(process.env.RETENTION_BATCH_SIZE);
  const batchSize = Math.max(
    1,
    Math.min(input.batchSize ?? (Number.isFinite(configuredBatch) ? configuredBatch : 500), 5_000),
  );
  const database = input.database ?? db;
  const storage = input.storage ?? { deleteFile: (path) => storageService.deleteFile(path) };
  const result: RetentionRunResult = {
    mode,
    ranAt: now.toISOString(),
    batchSize,
    tables: {},
  };

  const holds = await database
    .select({ entityType: privacyLegalHolds.entityType, entityId: privacyLegalHolds.entityId })
    .from(privacyLegalHolds)
    .where(sql`${privacyLegalHolds.releasedAt} is null`);
  const held = new Set(holds.map((row) => key(row.entityType, row.entityId)));
  const isHeld = (type: string, id: string) => held.has(key(type, id));

  const sessionCutoff = daysAgo(now, RETENTION_POLICY.sessions);
  const sessionRows = await database
    .select({ id: sessions.id })
    .from(sessions)
    .where(lt(sessions.expiresAt, sessionCutoff))
    .limit(batchSize);
  const sessionIds = sessionRows.filter((row) => !isHeld("session", row.id)).map((row) => row.id);
  result.tables.sessions = { due: sessionRows.length, applied: 0, skipped: 0 };
  if (mode === "enforce" && sessionIds.length > 0) {
    const deleted = await database
      .delete(sessions)
      .where(inArray(sessions.id, sessionIds))
      .returning({ id: sessions.id });
    result.tables.sessions.applied = deleted.length;
  }

  const rateRows = await database
    .select({ id: rateLimitBuckets.id })
    .from(rateLimitBuckets)
    .where(lt(rateLimitBuckets.expiresAt, now))
    .limit(batchSize);
  result.tables.rateLimitBuckets = { due: rateRows.length, applied: 0, skipped: 0 };
  if (mode === "enforce" && rateRows.length > 0) {
    const deleted = await database
      .delete(rateLimitBuckets)
      .where(
        inArray(
          rateLimitBuckets.id,
          rateRows.map((row) => row.id),
        ),
      )
      .returning({ id: rateLimitBuckets.id });
    result.tables.rateLimitBuckets.applied = deleted.length;
  }

  const jobCutoff = daysAgo(now, RETENTION_POLICY.jobs);
  const jobRows = await database
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(inArray(jobs.status, ["completed", "failed"]), lt(jobs.updatedAt, jobCutoff)))
    .limit(batchSize);
  result.tables.jobs = { due: jobRows.length, applied: 0, skipped: 0 };
  if (mode === "enforce" && jobRows.length > 0) {
    const deleted = await database
      .delete(jobs)
      .where(
        inArray(
          jobs.id,
          jobRows.map((row) => row.id),
        ),
      )
      .returning({ id: jobs.id });
    result.tables.jobs.applied = deleted.length;
  }

  const webhookCutoff = daysAgo(now, RETENTION_POLICY.webhookEvents);
  const webhookRows = await database
    .select({ id: processedWebhookEvents.id })
    .from(processedWebhookEvents)
    .where(lt(processedWebhookEvents.processedAt, webhookCutoff))
    .limit(batchSize);
  result.tables.webhookEvents = { due: webhookRows.length, applied: 0, skipped: 0 };
  if (mode === "enforce" && webhookRows.length > 0) {
    const deleted = await database
      .delete(processedWebhookEvents)
      .where(
        inArray(
          processedWebhookEvents.id,
          webhookRows.map((row) => row.id),
        ),
      )
      .returning({ id: processedWebhookEvents.id });
    result.tables.webhookEvents.applied = deleted.length;
  }

  const tokenCutoff = daysAgo(now, RETENTION_POLICY.emailTokens);
  const tokenRows = await database
    .select({ id: emailVerificationTokens.id })
    .from(emailVerificationTokens)
    .where(lt(emailVerificationTokens.expiresAt, tokenCutoff))
    .limit(batchSize);
  result.tables.emailTokens = { due: tokenRows.length, applied: 0, skipped: 0 };
  if (mode === "enforce" && tokenRows.length > 0) {
    const deleted = await database
      .delete(emailVerificationTokens)
      .where(
        inArray(
          emailVerificationTokens.id,
          tokenRows.map((row) => row.id),
        ),
      )
      .returning({ id: emailVerificationTokens.id });
    result.tables.emailTokens.applied = deleted.length;
  }

  const requestCutoff = daysAgo(now, RETENTION_POLICY.privacyRequests);
  const requestRows = await database
    .select({ id: privacyRequests.id })
    .from(privacyRequests)
    .where(and(isNotNull(privacyRequests.closedAt), lt(privacyRequests.closedAt, requestCutoff)))
    .limit(batchSize);
  const requestIds = requestRows
    .filter((row) => !isHeld("privacy_request", row.id))
    .map((row) => row.id);
  result.tables.privacyRequests = {
    due: requestRows.length,
    applied: 0,
    skipped: requestRows.length - requestIds.length,
  };
  if (mode === "enforce" && requestIds.length > 0) {
    const deleted = await database
      .delete(privacyRequests)
      .where(inArray(privacyRequests.id, requestIds))
      .returning({ id: privacyRequests.id });
    result.tables.privacyRequests.applied = deleted.length;
  }

  const deletionCutoff = daysAgo(now, RETENTION_POLICY.accountDeletionRequests);
  const deletionRows = await database
    .select({ id: accountDeletionRequests.id })
    .from(accountDeletionRequests)
    .where(
      and(
        inArray(accountDeletionRequests.status, ["completed", "cancelled"]),
        lt(accountDeletionRequests.updatedAt, deletionCutoff),
      ),
    )
    .limit(batchSize);
  const deletionIds = deletionRows
    .filter((row) => !isHeld("account_deletion_request", row.id))
    .map((row) => row.id);
  result.tables.accountDeletionRequests = {
    due: deletionRows.length,
    applied: 0,
    skipped: deletionRows.length - deletionIds.length,
  };
  if (mode === "enforce" && deletionIds.length > 0) {
    const deleted = await database
      .delete(accountDeletionRequests)
      .where(inArray(accountDeletionRequests.id, deletionIds))
      .returning({ id: accountDeletionRequests.id });
    result.tables.accountDeletionRequests.applied = deleted.length;
  }

  const contactCutoff = daysAgo(now, RETENTION_POLICY.contactMessages);
  const contactRows = await database
    .select({ id: contactMessages.id })
    .from(contactMessages)
    .where(
      and(
        lt(contactMessages.createdAt, contactCutoff),
        isNull(contactMessages.notificationAttemptId),
        isNull(contactMessages.acknowledgmentAttemptId),
      ),
    )
    .limit(batchSize);
  const [claimedContact] = await database
    .select({ count: sql<number>`count(*)::int` })
    .from(contactMessages)
    .where(
      and(
        lt(contactMessages.createdAt, contactCutoff),
        or(
          isNotNull(contactMessages.notificationAttemptId),
          isNotNull(contactMessages.acknowledgmentAttemptId),
        ),
      ),
    );
  const claimedContactCount = claimedContact?.count ?? 0;
  // A retained delivery claim is the only recovery record for a send whose
  // outcome is unknown. Claims are excluded before the batch limit so they
  // cannot starve ordinary expiry; holds still consume the batch (pre-existing).
  const contactIds = contactRows
    .filter((row) => !isHeld("contact_message", row.id))
    .map((row) => row.id);
  result.tables.contactMessages = {
    due: contactRows.length + claimedContactCount,
    applied: 0,
    skipped: contactRows.length - contactIds.length + claimedContactCount,
  };
  if (mode === "enforce" && contactIds.length > 0) {
    const deleted = await database
      .delete(contactMessages)
      .where(
        and(
          inArray(contactMessages.id, contactIds),
          // Recheck on the locked row: a retry may have committed a claim after
          // the batch SELECT.
          isNull(contactMessages.notificationAttemptId),
          isNull(contactMessages.acknowledgmentAttemptId),
        ),
      )
      .returning({ id: contactMessages.id });
    result.tables.contactMessages.applied = deleted.length;
  }

  const orderCutoff = daysAgo(now, RETENTION_POLICY.orders);
  const orderRows = await database
    .select({ id: orders.id })
    .from(orders)
    .where(lt(orders.createdAt, orderCutoff))
    .limit(batchSize);
  const orderIds = orderRows.filter((row) => !isHeld("order", row.id)).map((row) => row.id);
  result.tables.orders = {
    due: orderRows.length,
    applied: 0,
    skipped: orderRows.length - orderIds.length,
  };
  if (mode === "enforce" && orderIds.length > 0) {
    await database.transaction(async (tx) => {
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
    });
    result.tables.orders.applied = orderIds.length;
  }

  const bookingCutoff = daysAgo(now, RETENTION_POLICY.bookings);
  const bookingRows = await database
    .select({ id: bookings.id })
    .from(bookings)
    .where(lt(bookings.scheduledEndAt, bookingCutoff))
    .limit(batchSize);
  const bookingIds = bookingRows.filter((row) => !isHeld("booking", row.id)).map((row) => row.id);
  result.tables.bookings = {
    due: bookingRows.length,
    applied: 0,
    skipped: bookingRows.length - bookingIds.length,
  };
  if (mode === "enforce" && bookingIds.length > 0) {
    const updated = await database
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
      .where(inArray(bookings.id, bookingIds))
      .returning({ id: bookings.id });
    result.tables.bookings.applied = updated.length;
  }

  const deliverableCutoff = daysAgo(now, RETENTION_POLICY.deliverables);
  const deliverableRows = await database
    .select({ id: deliverables.id, storagePath: deliverables.storagePath })
    .from(deliverables)
    .where(
      and(
        lt(deliverables.createdAt, deliverableCutoff),
        sql`coalesce(${deliverables.metadata}->>'anonymized', 'false') <> 'true'`,
      ),
    )
    .limit(batchSize);
  const deliverableDue = deliverableRows.filter((row) => !isHeld("deliverable", row.id));
  result.tables.deliverables = {
    due: deliverableRows.length,
    applied: 0,
    skipped: deliverableRows.length - deliverableDue.length,
  };
  if (mode === "enforce" && deliverableDue.length > 0) {
    for (const row of deliverableDue) {
      await storage.deleteFile(row.storagePath);
    }
    const updated = await database
      .update(deliverables)
      .set({ userId: null, metadata: { anonymized: true } })
      .where(
        inArray(
          deliverables.id,
          deliverableDue.map((row) => row.id),
        ),
      )
      .returning({ id: deliverables.id });
    result.tables.deliverables.applied = updated.length;
  }

  const auditCutoff = daysAgo(now, RETENTION_POLICY.audit);
  const auditRows = await database
    .select({ id: adminAuditLog.id })
    .from(adminAuditLog)
    .where(lt(adminAuditLog.createdAt, auditCutoff))
    .limit(batchSize);
  const auditDue = auditRows.filter((row) => !isHeld("admin_audit_log", row.id));
  const heldAudit = auditRows.length - auditDue.length;
  const auditPurge = input.auditPurge ?? false;
  const auditResult: { due: number; applied: number; skipped: number; note?: string } = {
    due: auditRows.length,
    applied: 0,
    skipped: heldAudit,
  };
  result.tables.audit = auditResult;
  if (mode === "enforce" && auditDue.length > 0) {
    if (!auditPurge) {
      auditResult.skipped += auditDue.length;
      auditResult.note =
        "audit purge disabled; run with RETENTION_AUDIT_PURGE=1 using an elevated maintenance role";
    } else {
      try {
        const deleted = await database.transaction(async (tx) => {
          // Serialize with hold placement so a hold committed after the
          // pass-start snapshot cannot be deleted by a stale decision.
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext('privacy.audit_purge'))`);
          const activeHolds = await tx
            .select({ entityId: privacyLegalHolds.entityId })
            .from(privacyLegalHolds)
            .where(
              and(
                eq(privacyLegalHolds.entityType, "admin_audit_log"),
                inArray(
                  privacyLegalHolds.entityId,
                  auditDue.map((row) => row.id),
                ),
                sql`${privacyLegalHolds.releasedAt} is null`,
              ),
            );
          const heldNow = new Set(activeHolds.map((hold) => hold.entityId));
          const deletable = auditDue.filter((row) => !heldNow.has(row.id));
          auditResult.skipped += auditDue.length - deletable.length;
          if (deletable.length === 0) return 0;
          const rows = await tx
            .delete(adminAuditLog)
            .where(
              inArray(
                adminAuditLog.id,
                deletable.map((row) => row.id),
              ),
            )
            .returning({ id: adminAuditLog.id });
          return rows.length;
        });
        auditResult.applied = deleted;
      } catch {
        auditResult.skipped += auditDue.length;
        auditResult.note =
          "audit history is append-only; purge requires an elevated maintenance role";
      }
    }
  } else if (mode === "enforce" && heldAudit > 0) {
    auditResult.note = "held audit rows preserved";
  }

  try {
    await database.insert(adminAuditLog).values({
      actorUserId: null,
      action: "privacy.retention_run",
      entityType: "retention",
      entityId: now.toISOString().slice(0, 10),
      before: null,
      after: { mode, tables: result.tables },
    });
    result.auditWritten = true;
  } catch {
    result.auditWritten = false;
  }

  return result;
}

/** Once-per-UTC-day scheduled enqueue; the worker handler is idempotent. */
export async function enqueueDailyRetentionJob(
  input: { now?: Date; database?: Database } = {},
): Promise<boolean> {
  const now = input.now ?? new Date();
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const [existing] = await (input.database ?? db)
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.queue, "maintenance"),
        eq(jobs.name, "retention.purge"),
        gte(jobs.createdAt, startOfDay),
      ),
    )
    .limit(1);
  if (existing) return false;

  await jobService.enqueue("maintenance", "retention.purge", { mode: retentionMode() });
  return true;
}

export const retentionHandler: JobHandler = async (payload) => {
  const mode =
    payload.mode === "enforce" || payload.mode === "dry_run" ? payload.mode : retentionMode();
  return { result: await runRetention({ mode }) };
};
