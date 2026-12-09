import { describe, expect, it } from "vitest";
import { ApiError, toErrorResponse } from "@/app/api/v1/_lib/http";
import { DomainError } from "@/infrastructure/errors/domain-error";

describe("API error disclosure", () => {
  it.each(["not found", "forbidden", "unauthorized", "other"])(
    "does not expose an unexpected %s error",
    async (keyword) => {
      const response = toErrorResponse(
        new Error(`${keyword}: select * from users where email='person@example.com'`),
      );
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({
        error: { code: "internal_error", message: "Internal server error" },
      });
    },
  );
  it("retains explicit public domain and API error contracts", async () => {
    const domain = toErrorResponse(new DomainError("not_found", "secret@example.com"));
    expect(domain.status).toBe(404);
    expect(JSON.stringify(await domain.json())).not.toContain("secret@example.com");
    const api = toErrorResponse(new ApiError(403, "forbidden", "Forbidden"));
    expect(api.status).toBe(403);
  });
  it("does not expose non-Error exceptions", async () => {
    const response = toErrorResponse({ cause: "secret@example.com" });
    expect(JSON.stringify(await response.json())).not.toContain("secret@example.com");
  });
});
