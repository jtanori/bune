import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { classifyStatus, formatPlan, planFromSpecs } from "../../scripts/sync-issue-state";

/**
 * ISS-166 AC3: prove the parser handles the *real* status-line formats in
 * `docs/planning/issues/`, and that only `Done` ever produces a close.
 *
 * The dangerous failure mode is not a crash — it is auto-closing a
 * `Verification` spec whose evidence a human has not confirmed. These tests
 * pin that boundary.
 */
describe("ISS-166: status classification", () => {
  it("treats every real status line in the repository correctly", () => {
    // Verbatim from docs/planning/issues/ (the long ones truncated at the same
    // point the trailing prose starts varying).
    const cases: Array<[string, ReturnType<typeof classifyStatus>]> = [
      ["Done", "done"],
      ["Done (2026-12-03)", "done"],
      [
        "Done (2026-12-05) — merged in PR #73; the production guard deferred to ISS-131 is now replaced by the guided wizard",
        "done",
      ],
      ["Done — implemented and verified against the production Neon database", "done"],
      [
        "Done — Phase 1 (PR #43, run 47270504452); Phases 2–3 (PR #45, run 47284592120). Issue closure deferred to maintainer.",
        "done",
      ],
      ["Verification", "verification"],
      ["Verification — owner role/governance/bootstrap implemented; CI green", "verification"],
      [
        "Verification — branch restore drill PASS (pre-migration, 0/0); dump/rollback/N-1 and re-review pending",
        "verification",
      ],
      [
        "Verification (implementation + PR CI evidence green; release workflow execution pending production-environment enablement)",
        "verification",
      ],
      ["Ready (planning complete; implementation not started)", "open"],
      ["Ready (script design; `--apply` needs owner sign-off)", "open"],
      ["Ready (mechanical fix scripted; review required for the standard)", "open"],
      ["Ready (batch plan in `docs/planning/BATCH-EXECUTION.md` §3)", "open"],
      ["Open", "open"],
      ["(missing)", "open"],
    ];

    for (const [status, expected] of cases) {
      expect(classifyStatus(status), status).toBe(expected);
    }
  });

  it("prefers Verification over Done when a line contains both", () => {
    // "implemented ... done" prose inside a Verification line must not close it.
    expect(classifyStatus("Verification — done, pending evidence review")).toBe("verification");
  });

  it("never classifies a not-started line as done, however it is worded", () => {
    expect(classifyStatus("Ready — not started; will be done in Sprint 2")).toBe("open");
    expect(classifyStatus("Backlog (done-ness unknown)")).toBe("open");
  });
});

describe("ISS-166: plan generation against the real spec directory", () => {
  const root = path.resolve(__dirname, "../..");

  it("reads every spec and proposes close only for Done", () => {
    const plan = planFromSpecs(root);
    expect(plan.length).toBeGreaterThan(40);

    const closers = plan.filter((spec) => spec.action === "close");
    for (const spec of closers) {
      expect(spec.classification, `${spec.id} would be closed`).toBe("done");
      expect(spec.githubIssue).not.toBeNull();
    }

    // Verification is reported, never closed — the whole point of ADR-033.
    const reviewers = plan.filter((spec) => spec.action === "report");
    for (const spec of reviewers) {
      expect(spec.classification).toBe("verification");
    }
    expect(reviewers.length).toBeGreaterThan(0);
  });

  it("skips specs that have no GitHub handle instead of inventing one", () => {
    const plan = planFromSpecs(root);
    for (const spec of plan.filter((entry) => entry.githubIssue === null)) {
      expect(spec.action).toBe("skip");
      expect(spec.reason).toBe("no GitHub issue linked");
    }
  });

  it("formats a dry-run plan without promising writes", () => {
    const plan = planFromSpecs(root, ["ISS-166"]);
    const lines = formatPlan(plan, { apply: false, openIssues: new Map() });
    expect(lines.some((line) => line.includes("DRY-RUN"))).toBe(true);
    expect(lines.some((line) => line.includes("no writes"))).toBe(true);
  });

  it("refuses to treat a spec without a status line as closable", () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sync-state-"));
    fs.mkdirSync(path.join(temp, "docs/planning/issues"), { recursive: true });
    fs.writeFileSync(
      path.join(temp, "docs/planning/issues/ISS-999-no-status.md"),
      "# ISS-999: no status\n\n- **GitHub**: #999\n",
    );
    const [spec] = planFromSpecs(temp);
    expect(spec?.status).toBe("(missing)");
    expect(spec?.action).toBe("skip");
  });
});
