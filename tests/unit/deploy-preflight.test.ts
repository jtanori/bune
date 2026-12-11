import { describe, expect, it } from "vitest";
import {
  emailTransportWarning,
  evaluatePendingContract,
  evaluatePendingExpand,
  isMissingMigrationsTable,
  mappedProductionEnv,
} from "../../scripts/deploy/preflight";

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

describe("email transport warning", () => {
  it("preserves the staging Mailpit warning but not ordinary passes", () => {
    expect(
      emailTransportWarning([
        {
          check: "email-transport",
          severity: "block",
          status: "warn",
          detail: "captured, not delivered",
        },
      ]),
    ).toMatchObject({
      name: "email-transport",
      severity: "warn",
      status: "warn",
      detail: "captured, not delivered",
    });
    expect(
      emailTransportWarning([
        { check: "email-transport", severity: "block", status: "pass", detail: "resend" },
      ]),
    ).toBeNull();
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

describe("Unit: pending contract decisions on a fresh database", () => {
  const pending = { contract: ["0013_audit_immutability"] };
  const none = { contract: [] };

  it("treats contract migrations as initial schema on a fresh empty database", () => {
    expect(
      evaluatePendingContract(pending, {
        dryRun: false,
        contractOnly: false,
        freshEmpty: true,
      }),
    ).toMatchObject({ status: "pass" });
  });

  it("still blocks a pending contract on an existing database", () => {
    expect(
      evaluatePendingContract(pending, {
        dryRun: false,
        contractOnly: false,
        freshEmpty: false,
      }),
    ).toMatchObject({ status: "fail" });
  });

  it("skips a dry-run instead of claiming release clearance", () => {
    expect(
      evaluatePendingContract(pending, {
        dryRun: true,
        contractOnly: false,
        freshEmpty: false,
      }),
    ).toMatchObject({ status: "skip" });
  });

  it("keeps the contract workflow's expected pending contract", () => {
    expect(
      evaluatePendingContract(pending, {
        dryRun: false,
        contractOnly: true,
        freshEmpty: false,
      }),
    ).toMatchObject({ status: "pass" });
    expect(
      evaluatePendingContract(none, {
        dryRun: false,
        contractOnly: true,
        freshEmpty: false,
      }),
    ).toMatchObject({ status: "fail" });
  });

  it("passes when nothing is pending", () => {
    expect(
      evaluatePendingContract(none, {
        dryRun: false,
        contractOnly: false,
        freshEmpty: false,
      }),
    ).toMatchObject({ status: "pass" });
  });
});


describe("Unit: contract catch-up expand gate", () => {
  const pendingExpand = { expand: ["0007_legal_documents", "0014_privacy_foundation"] };

  it("is not evaluated outside a contract-only run", () => {
    expect(
      evaluatePendingExpand(pendingExpand, { contractOnly: false, allowExpandCatchup: false }),
    ).toBeNull();
  });

  it("passes when the expand release is already applied", () => {
    expect(
      evaluatePendingExpand({ expand: [] }, { contractOnly: true, allowExpandCatchup: false }),
    ).toMatchObject({ status: "pass" });
  });

  it("blocks pending expand by default", () => {
    expect(
      evaluatePendingExpand(pendingExpand, { contractOnly: true, allowExpandCatchup: false }),
    ).toMatchObject({ status: "fail" });
  });

  it("allows pending expand only with explicit catch-up approval", () => {
    expect(
      evaluatePendingExpand(pendingExpand, { contractOnly: true, allowExpandCatchup: true }),
    ).toMatchObject({ status: "pass" });
    expect(
      evaluatePendingExpand(pendingExpand, { contractOnly: true, allowExpandCatchup: true })
        ?.detail,
    ).toContain("catch-up approved");
  });
});
