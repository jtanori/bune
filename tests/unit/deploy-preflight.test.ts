import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  emailTransportWarning,
  evaluateAppliedJournalPrefix,
  evaluateApplicationFirstContractRelease,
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

describe("Unit: applied migration journal prefix", () => {
  const migrationText = "-- migration-phase: expand\\nSELECT 1;";
  const hash = createHash("sha256").update(migrationText).digest("hex");
  const entries = [{ idx: 0, tag: "0001_initial", when: 1234 }];

  it("requires applied hashes and timestamps to match the selected journal prefix", () => {
    expect(
      evaluateAppliedJournalPrefix(
        entries,
        new Map([["0001_initial", migrationText]]),
        [{ hash, created_at: "1234" }],
        1,
      ),
    ).toMatchObject({ ok: true });
    expect(
      evaluateAppliedJournalPrefix(
        entries,
        new Map([["0001_initial", migrationText]]),
        [{ hash: "wrong", created_at: "1234" }],
        1,
      ),
    ).toMatchObject({ ok: false });
    expect(
      evaluateAppliedJournalPrefix(
        entries,
        new Map([["0001_initial", migrationText]]),
        [{ hash, created_at: "9999" }],
        1,
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("Unit: booking 0021 application-first release gate", () => {
  const eligible = {
    applied: 21,
    pending: ["0021_booking_valid_time_range"],
    expand: [],
    contract: ["0021_booking_valid_time_range"],
  };

  it("defers only the sole pending 0021 contract on an existing database", () => {
    expect(
      evaluateApplicationFirstContractRelease(eligible, {
        dryRun: false,
        contractOnly: false,
        freshEmpty: false,
      }),
    ).toMatchObject({ status: "pass", deferContractMigrations: true });
  });

  it("applies pending expands that precede the deferred 0021 contract", () => {
    const plan = {
      ...eligible,
      pending: ["0021_product_variant_sku_lower_unique", "0021_booking_valid_time_range"],
      expand: ["0021_product_variant_sku_lower_unique"],
    };
    expect(
      evaluateApplicationFirstContractRelease(plan, {
        dryRun: false,
        contractOnly: false,
        freshEmpty: false,
      }),
    ).toMatchObject({ status: "pass", deferContractMigrations: true });
  });

  it("rejects a fresh database, no pending contract, other contracts, and expands after the contract", () => {
    for (const plan of [
      { ...eligible, applied: 0 },
      { ...eligible, pending: [], contract: [] },
      {
        ...eligible,
        pending: ["0013_audit_immutability", "0021_booking_valid_time_range"],
        contract: ["0013_audit_immutability", "0021_booking_valid_time_range"],
      },
      {
        ...eligible,
        pending: ["0021_booking_valid_time_range", "0022_late_expand"],
        expand: ["0022_late_expand"],
      },
    ]) {
      expect(
        evaluateApplicationFirstContractRelease(plan, {
          dryRun: false,
          contractOnly: false,
          freshEmpty: false,
        }).status,
      ).toBe("fail");
    }
    expect(
      evaluateApplicationFirstContractRelease(eligible, {
        dryRun: false,
        contractOnly: false,
        freshEmpty: true,
      }).status,
    ).toBe("fail");
  });

  it("does not grant release clearance during dry runs or contract-only runs", () => {
    expect(
      evaluateApplicationFirstContractRelease(eligible, {
        dryRun: true,
        contractOnly: false,
        freshEmpty: false,
      }),
    ).toMatchObject({ status: "skip", deferContractMigrations: false });
    expect(
      evaluateApplicationFirstContractRelease(eligible, {
        dryRun: false,
        contractOnly: true,
        freshEmpty: false,
      }).status,
    ).toBe("fail");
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
