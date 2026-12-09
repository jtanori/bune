import { z } from "zod";
import { handleApi, json, parseJsonBody, ApiError } from "../../_lib/http";
import { requireApiUser } from "../../_lib/auth";
import { consumeRateLimit } from "@/modules/rate-limit/service";
import {
  createPrivacyRequest,
  listUserPrivacyRequests,
  PRIVACY_REQUEST_TYPES,
} from "@/modules/privacy/requests";

export const dynamic = "force-dynamic";

const CreatePrivacyRequestSchema = z.object({
  type: z.enum(PRIVACY_REQUEST_TYPES),
  details: z.string().trim().max(5000).optional(),
});

/** Public shape: the subject's own request, without staff/internal fields. */
function toPublicRequest(row: Awaited<ReturnType<typeof listUserPrivacyRequests>>[number]) {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    channel: row.channel,
    details: row.details,
    responseDueAt: row.responseDueAt.toISOString(),
    executionDueAt: row.executionDueAt?.toISOString() ?? null,
    respondedAt: row.respondedAt?.toISOString() ?? null,
    responseSummary: row.responseSummary,
    closedAt: row.closedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * The signed-in subject's ARCO request list (ISS-163 / ADR-043).
 *
 * Requests are always scoped by the session user id. There is no target-user
 * parameter, so a caller cannot read or create a request for someone else.
 */
export const GET = handleApi(async (request) => {
  const user = await requireApiUser(request);
  const rows = await listUserPrivacyRequests(user.id);
  return json({ data: rows.map(toPublicRequest) });
});

/**
 * Creates an ARCO request for the signed-in subject.
 *
 * Rate-limited per account: a request is a statutory record, not a chat
 * message, and the limiter prevents a compromised session from creating a
 * thousand due dates. Staff-created (offline) requests use the admin inbox.
 */
export const POST = handleApi(async (request) => {
  const user = await requireApiUser(request);
  const input = await parseJsonBody(request, CreatePrivacyRequestSchema);

  // A limiter outage must not block a statutory request; the persisted request
  // row remains the record. When the limiter is available, it bounds abuse from
  // a compromised session.
  const decision = await consumeRateLimit("privacy_request", `user:${user.id}`);
  if (decision && !decision.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(decision.retryAfterMs / 1000));
    throw new ApiError(429, "rate_limited", "Too many privacy requests", { retryAfterSeconds });
  }

  const created = await createPrivacyRequest({
    type: input.type,
    channel: "account",
    subjectEmail: user.email,
    details: input.details ?? null,
    userId: user.id,
    actorUserId: user.id,
  });

  return json({ data: toPublicRequest(created) }, { status: 201 });
});
