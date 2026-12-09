import { NextResponse } from "next/server";
import {
  normalizeCspReports,
  shouldLogViolation,
} from "@/modules/security/csp-report";
import { createLogger } from "@/infrastructure/logging/logger";

export const dynamic = "force-dynamic";

const logger = createLogger("csp");
const MAX_REPORT_BYTES = 16_384;

/**
 * Read at most `MAX_REPORT_BYTES` from the stream. Returns `null` when the body
 * exceeds the limit (caller answers 413) instead of buffering it first.
 */
async function readLimitedBody(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_REPORT_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return null;
  }

  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
}

/**
 * CSP report sink (ISS-161). Public and unauthenticated by design — browsers
 * post here without credentials. We stream-cap the body, drop every URL
 * path/query, and dedupe bursts before logging; see `modules/security/csp-report`.
 */
export async function POST(request: Request) {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_REPORT_BYTES) {
    return new NextResponse(null, { status: 413 });
  }

  const raw = await readLimitedBody(request);
  if (raw === null) {
    return new NextResponse(null, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }

  for (const violation of normalizeCspReports(payload)) {
    if (!shouldLogViolation(violation)) continue;
    logger.warn("CSP violation", { ...violation });
  }

  return new NextResponse(null, { status: 204 });
}
