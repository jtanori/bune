import { createHmac, timingSafeEqual } from "node:crypto";
import type { ImportFormat } from "./types";

/**
 * Signed, short-lived preview token (ISS-213).
 *
 * Committing requires a token issued by the preview for the same actor and file
 * hash. This makes the read-only preview a real step for direct API callers, not
 * just a UI convention, without a preview table or extra round-trip state.
 */

const TTL_MS = 30 * 60 * 1000;

interface PreviewPayload {
  actorId: string;
  fileHash: string;
  format: ImportFormat | null;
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
  now?: number;
}): string {
  const payload: PreviewPayload = {
    actorId: input.actorId,
    fileHash: input.fileHash,
    format: input.format,
    exp: (input.now ?? Date.now()) + TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function verifyPreviewToken(
  token: string,
  input: { actorId: string; fileHash: string; format: ImportFormat | null; now?: number },
): boolean {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return false;

  const expected = sign(encoded);
  const received = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    received.length !== expectedBuffer.length ||
    !timingSafeEqual(received, expectedBuffer)
  ) {
    return false;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as PreviewPayload;
    return (
      payload.actorId === input.actorId &&
      payload.fileHash === input.fileHash &&
      payload.format === input.format &&
      payload.exp > (input.now ?? Date.now())
    );
  } catch {
    return false;
  }
}
