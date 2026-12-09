import { describe, expect, it } from "vitest";
import { postgresJsConnectionString } from "@/infrastructure/db/urls";

describe("postgres.js connection string normalization", () => {
  it("removes sslrootcert while preserving the rest of the query verbatim", () => {
    const input =
      "postgresql://u:p@h/db?sslmode=verify-full&sslrootcert=system&options=-c%20statement_timeout%3D0";
    expect(postgresJsConnectionString(input)).toBe(
      "postgresql://u:p@h/db?sslmode=verify-full&options=-c%20statement_timeout%3D0",
    );
  });

  it("handles sslrootcert as the first, last or only parameter", () => {
    expect(postgresJsConnectionString("postgresql://u@h/db?sslrootcert=system&a=1")).toBe(
      "postgresql://u@h/db?a=1",
    );
    expect(postgresJsConnectionString("postgresql://u@h/db?a=1&sslrootcert=system")).toBe(
      "postgresql://u@h/db?a=1",
    );
    expect(postgresJsConnectionString("postgresql://u@h/db?sslrootcert=system")).toBe(
      "postgresql://u@h/db",
    );
  });

  it("leaves URLs without sslrootcert untouched", () => {
    const input = "postgresql://u@h/db?sslmode=require";
    expect(postgresJsConnectionString(input)).toBe(input);
  });
});
