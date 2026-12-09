import { z } from "zod";
import {
  AccountAlreadyExistsError,
  registerCustomerAccount,
} from "@/modules/identity/auth-session";
import { createSessionToken } from "@/modules/identity/service";
import { ApiError, handleApi, json, parseJsonBody } from "../../_lib/http";
import { SESSION_TTL_SECONDS, setSessionCookie } from "../../_lib/auth";

const RegisterSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(200),
});

export const POST = handleApi(async (request) => {
  const input = await parseJsonBody(request, RegisterSchema);

  let user: { id: string; email: string; role: string };
  try {
    user = await registerCustomerAccount(input.email, input.password);
  } catch (error) {
    if (error instanceof AccountAlreadyExistsError) {
      throw new ApiError(409, "email_taken", "An account with this email already exists");
    }
    throw error;
  }

  const token = await createSessionToken(user.id);
  const response = json(
    {
      data: {
        token,
        expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString(),
        user,
      },
    },
    { status: 201 },
  );
  setSessionCookie(response, token);
  return response;
});
