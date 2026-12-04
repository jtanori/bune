import { describe, expect, it } from "vitest";
import {
  evaluateRequiredChecks,
  REQUIRED_CHECKS,
  type CheckRun,
} from "../../scripts/deploy/ci-assert";

function run(name: string, conclusion: string | null, status = "completed"): CheckRun {
  return { name, status, conclusion };
}

const required = ["Full System Verification", "Schema drift"] as const;

describe("Unit: exact-SHA required checks (REL2-AC-02)", () => {
  it("passes only when every required check is completed and successful", () => {
    const result = evaluateRequiredChecks(
      [run("Full System Verification", "success"), run("Schema drift", "success")],
      required,
    );
    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it("fails a missing check", () => {
    const result = evaluateRequiredChecks([run("Full System Verification", "success")], required);
    expect(result.ok).toBe(false);
    expect(result.failures).toEqual([{ name: "Schema drift", state: "missing" }]);
  });

  it("fails a failed, skipped, or neutral run", () => {
    for (const conclusion of ["failure", "skipped", "neutral", "cancelled", "timed_out"]) {
      const result = evaluateRequiredChecks(
        [run("Full System Verification", conclusion), run("Schema drift", "success")],
        required,
      );
      expect(result.ok, conclusion).toBe(false);
      expect(result.failures[0]?.name).toBe("Full System Verification");
    }
  });

  it("fails an in-progress run", () => {
    const result = evaluateRequiredChecks(
      [run("Full System Verification", null, "in_progress"), run("Schema drift", "success")],
      required,
    );
    expect(result.ok).toBe(false);
    expect(result.failures[0]?.state).toBe("in_progress");
  });

  it("accepts a duplicate run when at least one is successful", () => {
    const result = evaluateRequiredChecks(
      [
        run("Full System Verification", "failure"),
        run("Full System Verification", "success"),
        run("Schema drift", "success"),
      ],
      required,
    );
    expect(result.ok).toBe(true);
  });

  it("uses the ISS-128 required job names", () => {
    expect(REQUIRED_CHECKS).toContain(
      "Full System Verification (Static, Unit, Integration, Build)",
    );
    expect(REQUIRED_CHECKS).toContain("Schema drift");
    expect(REQUIRED_CHECKS).toContain("Migration phase");
    expect(REQUIRED_CHECKS).toContain("Migration rehearsal");
  });
});
