import { describe, expect, it } from "vitest";
import {
  isUniqueViolation,
  PG_UNIQUE_VIOLATION,
  postgresError,
} from "@/modules/catalog/errors";

/**
 * ISS-170 — duplicate-slug detection depends on reading through drizzle's
 * error wrapper.
 *
 * Under drizzle 0.45 a failed query throws `DrizzleQueryError` with the
 * driver error on `cause`. The dashboard action catches that to turn a
 * duplicate slug/SKU into `?error=duplicate_slug`; if it reads `.code`
 * directly it finds `undefined` and rethrows, so the operator gets a 500 for
 * the most ordinary mistake there is (creating two products with the same
 * slug).
 *
 * This is a pure unit test precisely because the integration suite cannot
 * reach it locally and CI only reaches it when the duplicate path is
 * exercised.
 */
describe("Unit: Postgres error unwrapping (ISS-170)", () => {
  it("reads the code off a bare driver error", () => {
    expect(postgresError({ code: PG_UNIQUE_VIOLATION, message: "duplicate key" }).code).toBe(
      "23505",
    );
  });

  it("reads the code through DrizzleQueryError's cause", () => {
    const wrapped = {
      message: 'Failed query: insert into "products" …',
      cause: { code: PG_UNIQUE_VIOLATION, message: "duplicate key value" },
    };
    expect(isUniqueViolation(wrapped)).toBe(true);
  });

  it("reads through two levels of wrapping (transaction -> query)", () => {
    const nested = {
      message: "Failed query",
      cause: {
        message: "Failed query",
        cause: { code: PG_UNIQUE_VIOLATION, message: "duplicate key value" },
      },
    };
    expect(isUniqueViolation(nested)).toBe(true);
  });

  it("returns the outer error when no code exists anywhere", () => {
    const plain = { message: "boom" };
    expect(postgresError(plain)).toBe(plain);
  });

  it("does not treat unrelated failures as unique violations", () => {
    expect(isUniqueViolation({ code: "23514", cause: { code: "23514" } })).toBe(false);
    expect(isUniqueViolation(new Error("network"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
  });

  it("survives a self-referential cause without looping", () => {
    const circular: { message: string; cause?: unknown } = { message: "loop" };
    circular.cause = circular;
    // Bounded walk: returns rather than hanging.
    expect(postgresError(circular)).toEqual({ message: "loop", cause: circular });
  });

  it("agrees with the test-side helper's contract", async () => {
    // tests/helpers/postgres-error.ts is the twin used by the integration
    // suite. If these two ever disagree, one of them is silently wrong about
    // what drizzle throws.
    const { postgresError: testHelper } = await import("../../tests/helpers/postgres-error");
    const wrapped = { message: "outer", cause: { code: "23505", message: "dup" } };
    expect(testHelper(wrapped).code).toBe(postgresError(wrapped).code);
    expect(testHelper(wrapped).message).toBe(postgresError(wrapped).message);
  });
});
