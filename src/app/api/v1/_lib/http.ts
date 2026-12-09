import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { CheckoutPaymentError } from "@/modules/payments/checkout";
import { PaymentProviderError } from "@/modules/payments/types";
import { LegalConsentError } from "@/modules/compliance/consent";
import { InsufficientStockError } from "@/modules/inventory/types";
import { runWithRequestContext } from "@/infrastructure/logging/logger";

export interface ApiRouteContext<TParams extends Record<string, string> = Record<string, string>> {
  params: Promise<TParams>;
}

type ApiHandler<TParams extends Record<string, string>> = (
  request: NextRequest,
  context: ApiRouteContext<TParams>,
) => Promise<Response> | Response;

/** Rebuild the response when its headers are immutable (e.g. Response.redirect). */
function withRequestId(response: Response, requestId: string): Response {
  const headers = new Headers(response.headers);
  headers.set("x-request-id", requestId);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function json(data: unknown, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

const CHECKOUT_ERROR_MESSAGES: Record<CheckoutPaymentError["code"], string> = {
  payment_not_configured: "Payment is not configured",
  payment_failed: "Payment failed",
  payment_pending: "Payment is pending confirmation",
};

export function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): NextResponse {
  return NextResponse.json(
    { error: { code, message, ...(details === undefined ? {} : { details }) } },
    { status },
  );
}

export function noContent(): NextResponse {
  return new NextResponse(null, { status: 204 });
}

/**
 * Wraps a route handler so every thrown domain/Zod error becomes a stable JSON
 * error envelope. The route handler itself stays a thin transport adapter.
 */
export function handleApi<TParams extends Record<string, string> = Record<string, string>>(
  handler: ApiHandler<TParams>,
): (request: NextRequest, context: ApiRouteContext<TParams>) => Promise<Response> {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}

export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return errorResponse(error.status, error.code, error.message, error.details);
  }
  if (error instanceof LegalConsentError) {
    return errorResponse(error.code === "consent_required" ? 422 : 503, error.code, error.message);
  }
  if (error instanceof ZodError) {
    return errorResponse(400, "validation_error", "Invalid request payload", error.flatten());
  }
  if (error instanceof CheckoutPaymentError) {
    const status = error.code === "payment_pending" ? 409 : 402;
    return errorResponse(status, error.code, CHECKOUT_ERROR_MESSAGES[error.code]);
  }
  if (error instanceof PaymentProviderError) {
    return errorResponse(
      502,
      "payment_provider_error",
      "The payment provider rejected the request",
    );
  }
  if (error instanceof InsufficientStockError) {
    return errorResponse(409, "insufficient_stock", error.message, {
      variantId: error.variantId,
      requested: error.requested,
      available: error.available,
    });
  }

  const message = error instanceof Error ? error.message : "Unknown error";
  if (/not found/i.test(message)) {
    return errorResponse(404, "not_found", message);
  }
  if (/forbidden/i.test(message)) {
    return errorResponse(403, "forbidden", message);
  }
  if (/unauthori[sz]ed/i.test(message)) {
    return errorResponse(401, "unauthorized", message);
  }

  // Never leak internals in production. The message is useful in local/dev
  // tests and is deliberately omitted from production responses.
  return errorResponse(
    500,
    "internal_error",
    process.env.NODE_ENV === "production" ? "Internal server error" : message,
  );
}

/** Generous cap: real API payloads (checkout, product edits) are a few KB. */
const MAX_JSON_BODY_BYTES = 1_000_000;

export async function readJson(request: NextRequest): Promise<unknown> {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BODY_BYTES) {
    throw new ApiError(
      413,
      "payload_too_large",
      `Request body exceeds the ${MAX_JSON_BODY_BYTES} byte limit`,
    );
  }

  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > MAX_JSON_BODY_BYTES) {
    throw new ApiError(
      413,
      "payload_too_large",
      `Request body exceeds the ${MAX_JSON_BODY_BYTES} byte limit`,
    );
  }
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(400, "invalid_json", "Request body must be valid JSON");
  }
}

export async function parseJsonBody<TSchema extends ZodTypeAny>(
  request: NextRequest,
  schema: TSchema,
): Promise<z.infer<TSchema>> {
  return schema.parse(await readJson(request));
}

export function getBaseUrl(request: NextRequest): string {
  const configured = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/+$/, "");
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

export function requireParam(
  params: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const value = params[name];
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError(400, "invalid_request", `Missing path parameter '${name}'`);
  }
  return value;
}
