import type { NextRequest } from "next/server";
import type { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  getUserForSessionToken,
  type CurrentUser,
} from "@/modules/auth/service";
import { can, type Capability } from "@/modules/auth/permissions";
import { ApiError } from "./http";

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export type ApiUser = CurrentUser;

export function readBearerToken(request: NextRequest): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const [scheme, ...rest] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer") return null;
  const token = rest.join(" ").trim();
  return token.length > 0 ? token : null;
}

/**
 * Resolves the caller from `Authorization: Bearer <sessionToken>` first, then
 * from the existing session cookie. Reads the cookie from the request object
 * (not `next/headers`) so route handlers remain directly testable and external
 * clients can operate with zero cookie dependency.
 */
export async function resolveApiUser(request: NextRequest): Promise<ApiUser | null> {
  const token = readBearerToken(request) ?? request.cookies.get(SESSION_COOKIE_NAME)?.value ?? null;
  if (token === null) return null;
  return getUserForSessionToken(token);
}

export async function requireApiUser(request: NextRequest): Promise<ApiUser> {
  const user = await resolveApiUser(request);
  if (!user) {
    throw new ApiError(401, "unauthorized", "Authentication required");
  }
  return user;
}

export function requireCapability(user: ApiUser, capability: Capability): void {
  if (!can(user.role, capability)) {
    throw new ApiError(403, "forbidden", `Missing capability '${capability}'`);
  }
}

function cookieDomain(): string | undefined {
  const domain = process.env.COOKIE_DOMAIN?.trim();
  return domain && domain.length > 0 ? domain : undefined;
}

export function setSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: process.env.NODE_ENV === "production",
    ...(cookieDomain() ? { domain: cookieDomain() } : {}),
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.NODE_ENV === "production",
    ...(cookieDomain() ? { domain: cookieDomain() } : {}),
  });
}
