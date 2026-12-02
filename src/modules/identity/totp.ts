import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function generateTwoFactorSecret(): string {
  return randomBytes(20).toString("hex");
}

function codeForCounter(secret: string, counter: number): string {
  const buffer = Buffer.alloc(8);
  buffer.writeBigInt64BE(BigInt(counter));

  const hmac = createHmac("sha1", Buffer.from(secret, "hex"));
  hmac.update(buffer);
  const digest = hmac.digest();

  const offset = digest[digest.length - 1]! & 0xf;
  const code =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);

  return (code % 1000000).toString().padStart(6, "0");
}

function currentCounter(timeStepSeconds = 30): number {
  return Math.floor(Date.now() / 1000 / timeStepSeconds);
}

export function generateTOTPCode(secret: string, timeStepSeconds = 30): string {
  return codeForCounter(secret, currentCounter(timeStepSeconds));
}

/** Generates the code for a neighbouring time step (used for drift tests and tooling). */
export function generateTOTPCodeAtStep(
  secret: string,
  offsetSteps: number,
  timeStepSeconds = 30
): string {
  return codeForCounter(secret, currentCounter(timeStepSeconds) + offsetSteps);
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * RFC 6238 verification with one-step clock-drift tolerance in both directions.
 */
export function verifyTOTPCode(secret: string, token: string, windowSteps = 1): boolean {
  if (!secret || !/^\d{6}$/.test(token)) return false;

  const counter = currentCounter();
  let valid = false;
  for (let offset = -windowSteps; offset <= windowSteps; offset += 1) {
    if (safeEqual(codeForCounter(secret, counter + offset), token)) valid = true;
  }
  return valid;
}
