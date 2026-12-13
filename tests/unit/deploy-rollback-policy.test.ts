import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertRollbackTargetIsDifferent,
  canAutoRollback,
  canManualRollback,
  deliveryClaimRollbackProblem,
  expectedRollbackCurrentTarget,
  isTrustedReleaseWorkflowRun,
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
  it("rejects rollback to the expected active deployment before opening the delivery fence", () => {
    expect(() => assertRollbackTargetIsDifferent("dpl_current", "dpl_current")).toThrow(
      /already the expected active deployment/,
    );
    expect(() => assertRollbackTargetIsDifferent("dpl_previous", "dpl_current")).not.toThrow();

    const rollback = fs.readFileSync("scripts/deploy/rollback.ts", "utf8");
    const guard = rollback.indexOf("assertRollbackTargetIsDifferent(targetId, expectedCurrentId)");
    const openFence = rollback.indexOf("const fence = await openDeliveryClaimFence()");
    const preflight = rollback.indexOf("await verifyRollbackCurrentTarget(");
    const setFreeze = rollback.indexOf("await fence.setFreeze(freeze)");
    const recordAttempt = rollback.indexOf('rollback: { attempted: true, status: "unknown"');
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(openFence).toBeGreaterThan(guard);
    expect(preflight).toBeGreaterThan(openFence);
    expect(setFreeze).toBeGreaterThan(preflight);
    expect(recordAttempt).toBeGreaterThan(setFreeze);
  });

  it("trusts only completed release runs or default-branch manual dispatches for rollback evidence", () => {
    expect(
      isTrustedReleaseWorkflowRun(
        {
          path: ".github/workflows/release.yml",
          status: "completed",
          event: "release",
          headBranch: "v2",
          conclusion: "failure",
        },
        "main",
      ),
    ).toBe(true);
    expect(
      isTrustedReleaseWorkflowRun(
        {
          path: ".github/workflows/release.yml",
          status: "completed",
          event: "workflow_dispatch",
          headBranch: "main",
        },
        "main",
      ),
    ).toBe(true);
    expect(
      isTrustedReleaseWorkflowRun(
        {
          path: ".github/workflows/release.yml",
          status: "completed",
          event: "workflow_dispatch",
          headBranch: "feature/release-script",
        },
        "main",
      ),
    ).toBe(false);
    expect(
      isTrustedReleaseWorkflowRun(
        {
          path: ".github/workflows/other.yml",
          status: "completed",
          event: "workflow_dispatch",
          headBranch: "main",
        },
        "main",
      ),
    ).toBe(false);
    expect(
      isTrustedReleaseWorkflowRun(
        {
          path: ".github/workflows/release.yml",
          status: "in_progress",
          event: "release",
          headBranch: "v2",
        },
        "main",
      ),
    ).toBe(false);
  });

  it("allows auto-rollback for a schema-compatible smoke failure", () => {
    expect(canAutoRollback(base)).toEqual({ allowed: true });
  });

  it("blocks auto-rollback when a contract migration was applied", () => {
    const decision = canAutoRollback({ ...base, contractApplied: true });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toMatch(/contract/);
  });

  it("requires reconciliation instead of auto rollback when target verification failed", () => {
    expect(canAutoRollback({ ...base, targetVerificationFailed: true })).toEqual({
      allowed: false,
      reason: "production target verification failed; reconcile Vercel state before rollback",
    });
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

  it("requires an explicit target for promotion-unverified manual recovery", () => {
    const snapshot = { status: "promotion-unverified", id: "dpl_candidate" };
    expect(
      expectedRollbackCurrentTarget({ snapshot, auto: false, target: "previous" }),
    ).toBeUndefined();
    expect(expectedRollbackCurrentTarget({ snapshot, auto: false, target: "dpl_previous" })).toBe(
      "dpl_candidate",
    );
    expect(
      expectedRollbackCurrentTarget({ snapshot, auto: true, target: "dpl_previous" }),
    ).toBeUndefined();
    expect(
      expectedRollbackCurrentTarget({
        snapshot: { id: "dpl_candidate" },
        auto: false,
        target: "previous",
      }),
    ).toBeUndefined();
    expect(
      expectedRollbackCurrentTarget({
        snapshot: { id: "dpl_candidate" },
        auto: false,
        target: "dpl_previous",
      }),
    ).toBe("dpl_candidate");
    const promoting = { status: "promoting", id: "dpl_candidate" };
    expect(
      expectedRollbackCurrentTarget({ snapshot: promoting, auto: false, target: "previous" }),
    ).toBeUndefined();
    expect(
      expectedRollbackCurrentTarget({ snapshot: promoting, auto: false, target: "dpl_previous" }),
    ).toBe("dpl_candidate");
    expect(
      expectedRollbackCurrentTarget({ snapshot: promoting, auto: true, target: "dpl_previous" }),
    ).toBeUndefined();
    expect(
      expectedRollbackCurrentTarget({
        snapshot: { status: "verified", id: "dpl_candidate", activeTargetId: "dpl_live" },
        auto: true,
        target: "previous",
      }),
    ).toBe("dpl_live");
    const workflow = fs.readFileSync(".github/workflows/rollback.yml", "utf8");
    expect(workflow).toMatch(
      /\.deployment\.status == "promotion-unverified" and \.deployment\.id == \$active and \$target != "previous"/,
    );
    expect(workflow).toMatch(
      /\.deployment\.status == "promoting" and \.deployment\.id == \$active and \$target != "previous"/,
    );
    expect(workflow).toContain('.path == ".github/workflows/release.yml"');
    expect(workflow).toContain('.status == "completed"');
    expect(workflow).toContain('.event == "release"');
    expect(workflow).toContain(".head_branch == $default_branch");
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
