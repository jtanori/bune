import { z } from "zod";
import { ApiError, handleApi, json, parseJsonBody } from "../../../_lib/http";
import {
  confirmEmailVerification,
  EmailVerificationError,
} from "@/modules/privacy/email-verification";

export const dynamic = "force-dynamic";

const ConfirmSchema = z.object({
  token: z.string().trim().min(16).max(200),
});

function toApiError(error: unknown): never {
  if (!(error instanceof EmailVerificationError)) throw error;
  const status =
    error.code === "expired_token"
      ? 410
      : error.code === "email_taken" || error.code === "email_changed"
        ? 409
        : 400;
  throw new ApiError(status, error.code, error.message);
}

/**
 * Confirms a verification/change token. Authentication is the token itself;
 * requiring a live session would make the emailed link unusable in another
 * browser.
 */
export const POST = handleApi(async (request) => {
  const input = await parseJsonBody(request, ConfirmSchema);
  try {
    const confirmed = await confirmEmailVerification({ token: input.token });
    return json({ data: { purpose: confirmed.purpose, email: confirmed.email } });
  } catch (error) {
    toApiError(error);
  }
});
