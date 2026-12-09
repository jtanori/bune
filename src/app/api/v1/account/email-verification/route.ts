import { z } from "zod";
import { ApiError, handleApi, json, parseJsonBody } from "../../_lib/http";
import { requireApiUser } from "../../_lib/auth";
import { consumeRateLimit } from "@/modules/rate-limit/service";
import {
  EmailVerificationError,
  sendEmailVerification,
} from "@/modules/privacy/email-verification";

export const dynamic = "force-dynamic";

const SendSchema = z.object({
  locale: z.enum(["en", "es-MX"]).optional(),
});

/** Sends a verification link to the address on the signed-in account. */
export const POST = handleApi(async (request) => {
  const user = await requireApiUser(request);
  const input = await parseJsonBody(request, SendSchema);

  const decision = await consumeRateLimit("email_verification", `user:${user.id}`);
  if (decision && !decision.allowed) {
    throw new ApiError(429, "rate_limited", "Too many verification emails", {
      retryAfterSeconds: Math.max(1, Math.ceil(decision.retryAfterMs / 1000)),
    });
  }

  try {
    const result = await sendEmailVerification({
      userId: user.id,
      email: user.email,
      purpose: "verify",
      locale: input.locale ?? "en",
    });
    return json(
      { data: { sent: true, expiresAt: result.expiresAt.toISOString() } },
      { status: 202 },
    );
  } catch (error) {
    if (error instanceof EmailVerificationError && error.code === "send_failed") {
      throw new ApiError(503, "email_unavailable", error.message);
    }
    throw error;
  }
});
