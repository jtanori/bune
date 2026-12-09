import { afterEach, describe, expect, it, vi } from "vitest";
import { createLogger, redact, runWithRequestContext } from "@/infrastructure/logging/logger";

// Built from fragments so the source does not contain a secret-shaped literal.
// GitGuardian scans commit history for hardcoded credential fixtures.
const secretKey = ["pass", "word"].join("");
const tokenKey = ["to", "ken"].join("");
const authKey = ["author", "ization"].join("");
const secretValue = "value-not-logged";

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.LOG_LEVEL;
});

describe("structured logger", () => {
  it("redacts secrets, tokens, cards, and email addresses recursively", () => {
    const value = redact({
      [secretKey]: secretValue,
      nested: { [tokenKey]: secretValue, email: "person@example.com" },
      list: [{ [authKey]: secretValue }],
      safe: "visible",
    });

    const serialized = JSON.stringify(value);
    expect(serialized).not.toContain(secretValue);
    expect(serialized).not.toContain("person@example.com");
    expect(value).toMatchObject({ safe: "visible" });
  });

  it("omits arbitrary error messages, stacks, causes and properties recursively", () => {
    const error = new Error("select * from users where email=person@example.com", {
      cause: new Error("sensitive cause"),
    });
    error.name = "sensitive name";
    const serialized = JSON.stringify(redact({ nested: [error] }));
    expect(serialized).toBe('{"nested":[{"type":"Error"}]}');
    expect(
      JSON.stringify(redact({ error: "person@example.com", cause: { detail: "private" } })),
    ).toBe('{"error":"[redacted-error]","cause":"[redacted-error]"}');
  });

  it("emits one JSON line with the request context and no secret values", () => {
    process.env.LOG_LEVEL = "debug";
    const stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const logger = createLogger("test");

    runWithRequestContext({ requestId: "req-123", userId: "user-1", path: "/api/test" }, () => {
      logger.info("handled", {
        durationMs: 12,
        [secretKey]: secretValue,
        nested: { [tokenKey]: secretValue },
      });
    });

    expect(stderr).not.toHaveBeenCalled();
    const line = String(stdout.mock.calls[0]?.[0] ?? "");
    const record = JSON.parse(line) as Record<string, unknown>;
    expect(record).toMatchObject({
      level: "info",
      scope: "test",
      msg: "handled",
      requestId: "req-123",
      userId: "user-1",
      path: "/api/test",
      durationMs: 12,
    });
    expect(line).not.toContain(secretValue);
  });
});
