import { describe, expect, it } from "vitest";
import {
  directDatabaseUrl,
  runtimeDatabaseUrl,
  sameDatabaseIdentity,
} from "../../scripts/deploy/database-url";

const direct = "postgres://user:pass@ep-direct.us-east-1.aws.neon.tech/app";
const pooled = "postgres://user:pass@ep-direct-pooler.us-east-1.aws.neon.tech/app";

describe("Unit: direct database URL selection", () => {
  it("accepts a direct URL from any alias", () => {
    expect(directDatabaseUrl({ DATABASE_URL_UNPOOLED: direct })).toBe(direct);
    expect(directDatabaseUrl({ DIRECT_DATABASE_URL: direct })).toBe(direct);
  });

  it("rejects a pooled URL even when it comes from a direct alias", () => {
    expect(() => directDatabaseUrl({ DATABASE_URL_UNPOOLED: pooled })).toThrow(/pooled/);
    expect(() => directDatabaseUrl({ DATABASE_URL: pooled })).toThrow(/pooled/);
  });

  it("requires an explicit URL", () => {
    expect(() => directDatabaseUrl({})).toThrow(/required/);
    expect(() => runtimeDatabaseUrl({})).toThrow(/DATABASE_URL is required/);
    expect(runtimeDatabaseUrl({ DATABASE_URL: direct })).toBe(direct);
  });

  it("compares database identity by OID and name", () => {
    expect(sameDatabaseIdentity({ oid: "1", name: "app" }, { oid: "1", name: "app" })).toBe(true);
    expect(sameDatabaseIdentity({ oid: "1", name: "app" }, { oid: "2", name: "app" })).toBe(false);
    expect(sameDatabaseIdentity({ oid: "1", name: "app" }, { oid: "1", name: "other" })).toBe(
      false,
    );
  });
});
