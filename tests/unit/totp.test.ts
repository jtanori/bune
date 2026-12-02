import { describe, it, expect } from "vitest";
import {
  generateTwoFactorSecret,
  generateTOTPCode,
  generateTOTPCodeAtStep,
  verifyTOTPCode,
} from "@/modules/identity/totp";

describe("Unit: TOTP MFA utilities", () => {
  it("generates a secret and verifies its current code", () => {
    const secret = generateTwoFactorSecret();
    const code = generateTOTPCode(secret);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTOTPCode(secret, code)).toBe(true);
  });

  it("tolerates one time-step of clock drift in both directions", () => {
    const secret = generateTwoFactorSecret();
    expect(verifyTOTPCode(secret, generateTOTPCodeAtStep(secret, -1))).toBe(true);
    expect(verifyTOTPCode(secret, generateTOTPCodeAtStep(secret, 0))).toBe(true);
    expect(verifyTOTPCode(secret, generateTOTPCodeAtStep(secret, 1))).toBe(true);
  });

  it("rejects codes two or more steps away", () => {
    const secret = generateTwoFactorSecret();
    expect(verifyTOTPCode(secret, generateTOTPCodeAtStep(secret, -2))).toBe(false);
    expect(verifyTOTPCode(secret, generateTOTPCodeAtStep(secret, 2))).toBe(false);
  });

  it("rejects codes from another secret and malformed input", () => {
    const secret = generateTwoFactorSecret();
    expect(verifyTOTPCode(secret, generateTOTPCode(generateTwoFactorSecret()))).toBe(false);
    expect(verifyTOTPCode(secret, "12345")).toBe(false);
    expect(verifyTOTPCode(secret, "abcdef")).toBe(false);
  });
});
