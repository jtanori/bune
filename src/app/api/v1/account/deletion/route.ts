import { z } from "zod";
import { ApiError, handleApi, json, parseJsonBody } from "../../_lib/http";
import { requireApiUser } from "../../_lib/auth";
import { consumeRateLimit } from "@/modules/rate-limit/service";
import {
  AccountDeletionError,
  cancelAccountDeletion,
  enqueueAccountDeletionJob,
  getActiveAccountDeletion,
  requestAccountDeletion,
  verifyDeletionReauthentication,
  type AccountDeletionRow,
} from "@/modules/privacy/deletion";

export const dynamic = "force-dynamic";

const RequestDeletionSchema = z.object({
  password: z.string().min(1).max(200),
  totpCode: z.string().trim().max(20).optional(),
  confirmation: z.string().max(20),
});

function toPublic(row: AccountDeletionRow) {
  return {
    id: row.id,
    status: row.status,
    requestedAt: row.requestedAt.toISOString(),
    scheduledFor: row.scheduledFor.toISOString(),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    blockedReason: row.blockedReason,
  };
}

function toApiError(error: unknown): never {
  if (!(error instanceof AccountDeletionError)) throw error;
  const status =
    error.code === "not_found"
      ? 404
      : error.code === "reauth_failed" || error.code === "staff_account"
        ? 403
        : error.code === "confirmation_required"
          ? 400
          : 409;
  throw new ApiError(
    status,
    error.code,
    error.message,
    error.blocker ? { reason: error.blocker } : undefined,
  );
}

async function consumeDeletionBudget(userId: string): Promise<void> {
  // Fail open on a limiter outage: the re-authentication check is the security
  // boundary, and the limiter only bounds repeated attempts.
  const decision = await consumeRateLimit("account_deletion", `user:${userId}`);
  if (decision && !decision.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(decision.retryAfterMs / 1000));
    throw new ApiError(429, "rate_limited", "Too many deletion attempts", { retryAfterSeconds });
  }
}

/** The signed-in subject's active deletion request, or `null`. */
export const GET = handleApi(async (request) => {
  const user = await requireApiUser(request);
  const active = await getActiveAccountDeletion(user.id);
  return json({ data: active ? toPublic(active) : null });
});

/**
 * Requests deletion after password (and TOTP when enabled) re-authentication and
 * the literal DELETE confirmation. The request is scheduled 30 days out and can
 * be cancelled until execution starts.
 */
export const POST = handleApi(async (request) => {
  const user = await requireApiUser(request);
  await consumeDeletionBudget(user.id);
  const input = await parseJsonBody(request, RequestDeletionSchema);

  try {
    await verifyDeletionReauthentication({
      userId: user.id,
      password: input.password,
      totpCode: input.totpCode,
    });
    const created = await requestAccountDeletion({
      userId: user.id,
      confirmation: input.confirmation,
    });
    await enqueueAccountDeletionJob(created);
    return json({ data: toPublic(created) }, { status: 201 });
  } catch (error) {
    toApiError(error);
  }
});

/** Cancels the active request during the grace period. */
export const DELETE = handleApi(async (request) => {
  const user = await requireApiUser(request);
  // Cancellation is a safe, idempotent escape hatch; it must not share the
  // re-authentication attempt budget or a client can be locked out of cancelling.
  try {
    const cancelled = await cancelAccountDeletion({ userId: user.id });
    return json({ data: toPublic(cancelled) });
  } catch (error) {
    toApiError(error);
  }
});
