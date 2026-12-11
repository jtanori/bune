import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { ImportFormat } from "./types";

/**
 * Signed, short-lived preview token (ISS-213).
 *
 * Committing requires a token issued by the preview for the same actor and file
 * hash. This makes the read-only preview a real step for direct API callers, not
 * just a UI convention, without a preview table or extra round-trip state.
 */

const TTL_MS = 30 * 60 * 1000;

export interface PreviewPayload {
  /** Token shape version; version 2 adds the plan hash. */
  v: 2;
  actorId: string;
  fileHash: string;
  format: ImportFormat | null;
  /** The create/update/deactivate plan the operator confirmed. */
  planHash: string;
  /** True when the plan creates inventory rows or changes stock. */
  requiresInventory: boolean;
  /** One per preview; a fresh preview starts a new import rather than a replay. */
  jti: string;
  exp: number;
}

function secret(): string {
  const value = process.env.ORDER_PROOF_SECRET ?? process.env.BETTER_AUTH_SECRET;
  if (!value) {
    throw new Error("ORDER_PROOF_SECRET or BETTER_AUTH_SECRET is required for import previews");
  }
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createPreviewToken(input: {
  actorId: string;
  fileHash: string;
  format: ImportFormat | null;
  planHash?: string;
  requiresInventory?: boolean;
  now?: number;
}): string {
  const payload: PreviewPayload = {
    v: 2,
    actorId: input.actorId,
    fileHash: input.fileHash,
    format: input.format,
    planHash: input.planHash ?? "",
    requiresInventory: input.requiresInventory ?? false,
    jti: randomUUID(),
    exp: (input.now ?? Date.now()) + TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function decodePreviewToken(token: string, now: number = Date.now()): PreviewPayload | null {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;

  const expected = sign(encoded);
  const received = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (received.length !== expectedBuffer.length || !timingSafeEqual(received, expectedBuffer)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as PreviewPayload;
    if (
      payload.v !== 2 ||
      !payload.jti ||
      typeof payload.jti !== "string" ||
      typeof payload.planHash !== "string" ||
      typeof payload.requiresInventory !== "boolean"
    ) {
      return null;
    }
    return payload.exp > now ? payload : null;
  } catch {
    return null;
  }
}

export function verifyPreviewToken(
  token: string,
  input: {
    actorId: string;
    fileHash: string;
    format: ImportFormat | null;
    planHash?: string;
    now?: number;
  },
): boolean {
  const payload = decodePreviewToken(token, input.now);
  return Boolean(
    payload &&
    payload.actorId === input.actorId &&
    payload.fileHash === input.fileHash &&
    payload.format === input.format &&
    (input.planHash === undefined || payload.planHash === input.planHash),
  );
}
