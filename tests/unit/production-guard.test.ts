import { describe, expect, it } from "vitest";
import {
  assertAdminCreateAllowed,
  assertDemoSeedAllowed,
  isLocalDatabaseUrl,
  isProductionClassified,
  ProductionGuardError,
} from "@/infrastructure/db/production-guard";

const LOCAL = "postgres://commerce:commerce@localhost:5433/commerce";
const REMOTE = "postgres://app:pass@ep-cool-pooler.us-east-1.aws.neon.tech/commerce";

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
