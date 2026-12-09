import { z } from "zod";
import { ApiError, handleApi, json, parseJsonBody } from "../../_lib/http";
import { requireApiUser } from "../../_lib/auth";
import { consumeRateLimit } from "@/modules/rate-limit/service";
import { AccountDeletionError, verifyAccountReauthentication } from "@/modules/privacy/deletion";
import {
  EmailVerificationError,
  sendEmailVerification,
} from "@/modules/privacy/email-verification";

export const dynamic = "force-dynamic";

const ChangeEmailSchema = z.object({
  newEmail: z.string().trim().email().max(255),
  password: z.string().min(1).max(200),
  totpCode: z.string().trim().max(20).optional(),
  locale: z.enum(["en", "es-MX"]).optional(),
});

/**
 * Starts a verified email change. The account keeps its current address until
 * the link sent to the new address is confirmed; the response never includes the
 * raw token.
 */
export const POST = handleApi(async (request) => {
  const user = await requireApiUser(request);
  const input = await parseJsonBody(request, ChangeEmailSchema);

  const decision = await consumeRateLimit("email_change", `user:${user.id}`);
  if (decision && !decision.allowed) {
    throw new ApiError(429, "rate_limited", "Too many email change attempts", {
      retryAfterSeconds: Math.max(1, Math.ceil(decision.retryAfterMs / 1000)),
    });
  }

  try {
    await verifyAccountReauthentication({
      userId: user.id,
      password: input.password,
      totpCode: input.totpCode,
    });
  } catch (error) {
    if (error instanceof AccountDeletionError && error.code === "reauth_failed") {
      throw new ApiError(403, "reauth_failed", "Re-authentication failed");
    }
    throw error;
  }

  if (input.newEmail.trim().toLowerCase() === user.email.toLowerCase()) {
    throw new ApiError(400, "email_unchanged", "The new email is the current email");
  }

  try {
    const result = await sendEmailVerification({
      userId: user.id,
      email: input.newEmail,
      purpose: "change_email",
      locale: input.locale ?? "en",
    });
    return json(
      { data: { sent: true, expiresAt: result.expiresAt.toISOString() } },
      { status: 202 },
    );
  } catch (error) {
    if (error instanceof EmailVerificationError) {
      throw new ApiError(
        error.code === "send_failed" ? 503 : 400,
        error.code === "send_failed" ? "email_unavailable" : error.code,
        error.message,
      );
    }
    throw error;
  }
});
