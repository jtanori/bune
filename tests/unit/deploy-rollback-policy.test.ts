import { describe, expect, it } from "vitest";
import {
  canAutoRollback,
  canManualRollback,
  deliveryClaimRollbackProblem,
  type RollbackContext,
} from "../../scripts/deploy/rollback-policy";

const base: RollbackContext = {
  contractApplied: false,
  migrationFailed: false,
  healthOk: true,
  readyOk: true,
  smokeFailed: true,
};

describe("Unit: rollback eligibility (REL2-AC-09)", () => {
  it("allows auto-rollback for a schema-compatible smoke failure", () => {
    expect(canAutoRollback(base)).toEqual({ allowed: true });
  });

  it("blocks auto-rollback when a contract migration was applied", () => {
    const decision = canAutoRollback({ ...base, contractApplied: true });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toMatch(/contract/);
  });

  it("blocks auto-rollback for a database outage", () => {
    const decision = canAutoRollback({ ...base, readyOk: false });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toMatch(/database outage/);
  });

  it("blocks auto-rollback when the migration failed", () => {
    expect(canAutoRollback({ ...base, migrationFailed: true }).allowed).toBe(false);
  });

  it("does not auto-rollback without a smoke failure", () => {
    expect(canAutoRollback({ ...base, smokeFailed: false }).allowed).toBe(false);
  });

  it("allows a manual rollback for a healthy expand-only release", () => {
    expect(canManualRollback({ ...base, smokeFailed: false })).toEqual({ allowed: true });
  });

  it("blocks manual rollback for contract releases and DB outages", () => {
    expect(canManualRollback({ ...base, contractApplied: true }).allowed).toBe(false);
    expect(canManualRollback({ ...base, readyOk: false }).allowed).toBe(false);
  });

  it("blocks rollback while a retained delivery claim exists", () => {
    expect(deliveryClaimRollbackProblem(0)).toBeNull();
    expect(deliveryClaimRollbackProblem(2)).toMatch(/2 contact delivery claim/);
  });
});
