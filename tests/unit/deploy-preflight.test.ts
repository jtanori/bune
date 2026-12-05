import { describe, expect, it } from "vitest";
import { isMissingMigrationsTable, mappedProductionEnv } from "../../scripts/deploy/preflight";

describe("Unit: release preflight environment mapping (REL2-AC-03)", () => {
  it("maps PROD_* secrets onto the runtime contract names", () => {
    const mapped = mappedProductionEnv({
      PROD_DATABASE_URL: "postgres://prod-db/app",
      PROD_DATABASE_URL_UNPOOLED: "postgres://prod-direct/app",
      PROD_NEXT_PUBLIC_APP_URL: "https://shop.example.com",
      PROD_CRON_SECRET: "cron-secret",
      PROD_S3_ACCESS_KEY_ID: "AKIA",
      PROD_SMTP_HOST: "smtp.example.com",
    });

    expect(mapped.DATABASE_URL).toBe("postgres://prod-db/app");
    expect(mapped.DATABASE_URL_UNPOOLED).toBe("postgres://prod-direct/app");
    expect(mapped.NEXT_PUBLIC_APP_URL).toBe("https://shop.example.com");
    expect(mapped.CRON_SECRET).toBe("cron-secret");
    expect(mapped.S3_ACCESS_KEY_ID).toBe("AKIA");
    expect(mapped.SMTP_HOST).toBe("smtp.example.com");
  });

  it("leaves non-production values untouched", () => {
    const mapped = mappedProductionEnv({ DATABASE_URL: "postgres://local/app" });
    expect(mapped.DATABASE_URL).toBe("postgres://local/app");
  });
});

describe("Unit: first-deploy migration table detection (REL2-AC-03)", () => {
  it("treats a missing drizzle migrations table as zero applied", () => {
    expect(isMissingMigrationsTable({ code: "42P01" })).toBe(true);
  });

  it("does not hide real database errors", () => {
    expect(isMissingMigrationsTable({ code: "28P01" })).toBe(false);
    expect(isMissingMigrationsTable({ code: "ECONNREFUSED" })).toBe(false);
    expect(isMissingMigrationsTable(null)).toBe(false);
  });
});
