import { createHmac, randomBytes } from "node:crypto";

export function generateTwoFactorSecret(): string {
  return randomBytes(20).toString("hex");
}

export function generateTOTPCode(secret: string, timeStepSeconds = 30): string {
  const counter = Math.floor(Date.now() / 1000 / timeStepSeconds);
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

export function verifyTOTPCode(secret: string, token: string): boolean {
  if (!secret || !token || token.length !== 6) return false;
  const currentCode = generateTOTPCode(secret);
  return currentCode === token;
}
