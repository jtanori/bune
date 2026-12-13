import { describe, expect, it } from "vitest";
import {
  assertAdminCreateAllowed,
  assertDemoSeedAllowed,
  isLocalDatabaseUrl,
  isProductionClassified,
  ProductionGuardError,
} from "@/infrastructure/db/production-guard";

const LOCAL = "postgres://commerce:commerce@localhost:5434/commerce_bune";
const REMOTE = "postgres://app:pass@ep-cool-pooler.us-east-1.aws.neon.tech/commerce";

describe("isLocalDatabaseUrl loopback forms", () => {
  it("treats every loopback literal, IPv6 included, as local", () => {
    for (const host of ["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]) {
      const url = `postgres://commerce:commerce@${host}:5434/commerce_bune`;
      expect(isProductionClassified(url, {}), url).toBe(false);
    }
  });

  it("still classifies a remote host as production", () => {
    expect(isProductionClassified("postgres://u:p@db.example.test:5432/x", {})).toBe(true);
  });
});

describe("Unit: production-classified database guards (REL2-AC-11)", () => {
  it("classifies local URLs as non-production", () => {
    expect(isLocalDatabaseUrl(LOCAL)).toBe(true);
    expect(isProductionClassified(LOCAL, {})).toBe(false);
  });

  it("classifies non-local URLs and NODE_ENV=production as production", () => {
    expect(isLocalDatabaseUrl(REMOTE)).toBe(false);
    expect(isProductionClassified(REMOTE, {})).toBe(true);
    expect(isProductionClassified(LOCAL, { NODE_ENV: "production" })).toBe(true);
  });

  it("allows demo seeds locally but blocks remote targets", () => {
    expect(() => assertDemoSeedAllowed("seed", { url: LOCAL, env: {} })).not.toThrow();
    expect(() => assertDemoSeedAllowed("seed", { url: REMOTE, env: {} })).toThrow(
      ProductionGuardError,
    );
  });

  it("allows an explicit ALLOW_DEMO_SEED override except for --clean", () => {
    expect(() =>
      assertDemoSeedAllowed("seed", {
        url: REMOTE,
        env: { ALLOW_DEMO_SEED: "true" },
      }),
    ).not.toThrow();

    expect(() =>
      assertDemoSeedAllowed("seed", {
        clean: true,
        url: REMOTE,
        env: { ALLOW_DEMO_SEED: "true" },
      }),
    ).toThrow(/--clean is always blocked/);
  });

  it("blocks create-admin against a production-classified target", () => {
    expect(() => assertAdminCreateAllowed("create-admin", { url: LOCAL, env: {} })).not.toThrow();
    expect(() => assertAdminCreateAllowed("create-admin", { url: REMOTE, env: {} })).toThrow(
      ProductionGuardError,
    );
  });
});
