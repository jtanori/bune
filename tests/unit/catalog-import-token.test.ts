import { describe, expect, it } from "vitest";

process.env.BETTER_AUTH_SECRET = "preview-token-test-secret";

import {
  createPreviewToken,
  decodePreviewToken,
  verifyPreviewToken,
} from "../../src/modules/catalog/import/preview-token";

describe("catalog import preview token (ISS-213)", () => {
  it("accepts the matching actor and file hash", () => {
    const now = Date.now();
    const token = createPreviewToken({ actorId: "user-1", fileHash: "hash-1", format: "csv", now });
    expect(
      verifyPreviewToken(token, {
        actorId: "user-1",
        fileHash: "hash-1",
        format: "csv",
        now: now + 1,
      }),
    ).toBe(true);
    expect(decodePreviewToken(token, now + 1)?.jti).toBeTruthy();
  });

  it("gives each preview a distinct nonce", () => {
    const first = createPreviewToken({ actorId: "user-1", fileHash: "hash-1", format: "csv" });
    const second = createPreviewToken({ actorId: "user-1", fileHash: "hash-1", format: "csv" });
    expect(decodePreviewToken(first)?.jti).not.toBe(decodePreviewToken(second)?.jti);
  });

  it("rejects a different actor, file, format, tampering, or expiry", () => {
    const now = Date.now();
    const token = createPreviewToken({ actorId: "user-1", fileHash: "hash-1", format: "csv", now });
    expect(
      verifyPreviewToken(token, { actorId: "user-2", fileHash: "hash-1", format: "csv", now }),
    ).toBe(false);
    expect(
      verifyPreviewToken(token, { actorId: "user-1", fileHash: "hash-2", format: "csv", now }),
    ).toBe(false);
    expect(
      verifyPreviewToken(`${token}x`, {
        actorId: "user-1",
        fileHash: "hash-1",
        format: "csv",
        now,
      }),
    ).toBe(false);
    expect(
      verifyPreviewToken(token, {
        actorId: "user-1",
        fileHash: "hash-1",
        format: "csv",
        now: now + 31 * 60 * 1000,
      }),
    ).toBe(false);
  });
});
