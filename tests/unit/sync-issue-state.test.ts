import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  classifyStatus,
  formatPlan,
  linkedIssueNumbers,
  planFromSpecs,
  settleClosedIssues,
  untrackedIssues,
} from "../../scripts/sync-issue-state";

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

/**
 * ISS-211/ISS-212 regression: an issue opened without a spec was invisible to
 * both tracker scripts. `#118`/`#119` sat outside the plan entirely while the
 * summary still read like a complete inventory.
 */
describe("ISS-166 follow-up: untracked open issues are reported, not skipped", () => {
  const root = path.resolve(__dirname, "../..");
  const plan = planFromSpecs(root, ["ISS-166", "ISS-167"]);

  it("collects the issue numbers the plan already claims", () => {
    const linked = linkedIssueNumbers(plan);
    expect(linked.has(87)).toBe(true);
    expect(linked.has(88)).toBe(true);
  });

  it("lists open issues that no spec claims", () => {
    const open = new Map([
      [87, "ISS-166: issue-state reconciliation"],
      [118, "ISS-211 — Production email gate points at an unused SMTP path"],
      [119, "ISS-212 — BETTER_AUTH_* is a security control that does nothing"],
    ]);
    expect(untrackedIssues(plan, open).map((issue) => issue.number)).toEqual([118, 119]);
  });

  it("returns nothing when every open issue has a spec", () => {
    expect(
      untrackedIssues(
        plan,
        new Map([
          [87, "a"],
          [88, "b"],
        ]),
      ),
    ).toEqual([]);
  });

  it("prints each untracked issue and explains why it is invisible", () => {
    const open = new Map([[119, "ISS-212 — BETTER_AUTH_*"]]);
    const lines = formatPlan(plan, { apply: false, openIssues: open });
    expect(lines.some((line) => line.includes("UNTRACKED #119"))).toBe(true);
    expect(lines.some((line) => line.includes("have NO spec"))).toBe(true);
  });

  it("stays quiet when nothing is untracked", () => {
    const lines = formatPlan(plan, {
      apply: false,
      openIssues: new Map([
        [87, "a"],
        [88, "b"],
      ]),
    });
    expect(lines.some((line) => line.includes("UNTRACKED"))).toBe(false);
  });
});

/**
 * EPIC-010 (#1) reported as untracked, exclusively, for as long as it stayed
 * open. The tracker only walked `docs/planning/issues/`, so a documented epic
 * was indistinguishable from an issue nobody had written a document for — the
 * same silence ISS-211/ISS-212 produced, one directory over.
 */
describe("epics are tracked, and never closed", () => {
  const root = path.resolve(__dirname, "../..");

  it("parses epics from docs/planning/epics with their GitHub handle", () => {
    const epics = planFromSpecs(root).filter((entry) => entry.kind === "epic");
    expect(epics.length).toBeGreaterThan(0);
    const epic010 = epics.find((entry) => entry.id === "EPIC-010");
    expect(epic010?.githubIssue).toBe(1);
    expect(epic010?.file).toContain("docs/planning/epics/");
  });

  it("keeps both EPIC-011 documents distinguishable instead of collapsing them", () => {
    // ADR-033 §3: a superseded document is retained as a visible record, so the
    // duplicate numbering is a finding to report, not one to hide.
    const epic011 = planFromSpecs(root).filter((entry) => entry.id === "EPIC-011");
    expect(epic011).toHaveLength(2);
    const lines = formatPlan(epic011, { apply: false });
    expect(lines.some((line) => line.includes("EPIC-011-merchant-growth-features.md"))).toBe(true);
    expect(lines.some((line) => line.includes("EPIC-011-storefront-polish-and-release.md"))).toBe(
      true,
    );
  });

  it("never produces a close action for an epic, even one whose status says Done", () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sync-state-epic-"));
    fs.mkdirSync(path.join(temp, "docs/planning/epics"), { recursive: true });
    fs.writeFileSync(
      path.join(temp, "docs/planning/epics/EPIC-999-finishable.md"),
      "# EPIC-999: finishable\n\n- **Status**: Done\n- **GitHub**: #999\n",
    );
    const [epic] = planFromSpecs(temp).filter((entry) => entry.kind === "epic");
    expect(epic?.classification).toBe("done");
    expect(epic?.action).toBe("skip");
    expect(epic?.reason).toBe("epic container — never auto-closed");
  });

  it("counts an epic as claiming its issue, so it is not reported untracked", () => {
    const plan = planFromSpecs(root, ["EPIC-010"]);
    const open = new Map([[1, "EPIC-010: Post-Baseline Production Hardening"]]);
    expect(untrackedIssues(plan, open)).toEqual([]);
  });

  it("says both directories in the explanation, since either one answers it", () => {
    const plan = planFromSpecs(root, ["ISS-166"]);
    const lines = formatPlan(plan, { apply: false, openIssues: new Map([[118, "unclaimed"]]) });
    const explanation = lines.find((line) => line.includes("have NO spec"));
    expect(explanation).toContain("docs/planning/issues");
    expect(explanation).toContain("docs/planning/epics");
  });
});

/**
 * Two live documents used a metadata spelling the parser did not accept, and
 * the failure was silent in both directions: `#125` (ISS-213) parsed as
 * "no GitHub issue linked" and was reported UNTRACKED while naming its issue,
 * and DB-001 (`- **Status:** Done`) classified as open work forever.
 *
 * Every case below is verbatim from a file in this repository.
 */
describe("ISS-166 follow-up: metadata spelling variants", () => {
  const root = path.resolve(__dirname, "../..");

  it("reads the bracketed markdown-link GitHub form", () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sync-state-link-"));
    fs.mkdirSync(path.join(temp, "docs/planning/issues"), { recursive: true });
    fs.writeFileSync(
      path.join(temp, "docs/planning/issues/ISS-213-x.md"),
      "# ISS-213\n\n- **Status**: Proposed\n- **GitHub**: [#125](https://github.com/jtanori/com/issues/125)\n",
    );
    const [spec] = planFromSpecs(temp);
    expect(spec?.githubIssue).toBe(125);
  });

  it("reads the bare-number and em-dash-suffix forms", () => {
    for (const line of [
      "- **GitHub**: #118",
      "- **GitHub**: #118 — https://github.com/jtanori/com/issues/118",
    ]) {
      const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sync-state-bare-"));
      fs.mkdirSync(path.join(temp, "docs/planning/issues"), { recursive: true });
      fs.writeFileSync(
        path.join(temp, "docs/planning/issues/ISS-211-x.md"),
        `# ISS-211\n\n- **Status**: Open\n${line}\n`,
      );
      expect(planFromSpecs(temp)[0]?.githubIssue, line).toBe(118);
    }
  });

  it("reads the colon-inside-bold status form", () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sync-state-colon-"));
    fs.mkdirSync(path.join(temp, "docs/planning/issues"), { recursive: true });
    // Filename is ISS-shaped only because that is the pattern `planFromSpecs`
    // loads; the metadata line is DB-001's, verbatim.
    fs.writeFileSync(
      path.join(temp, "docs/planning/issues/ISS-999-colon-form.md"),
      "# DB-001\n\n- **Status:** Done\n",
    );
    const [spec] = planFromSpecs(temp);
    expect(spec?.status).toBe("Done");
    expect(spec?.classification).toBe("done");
  });

  it("rejects a status line with no delimiter, so malformed metadata cannot authorise a close", () => {
    // The revision that added the colon-inside-bold form also dropped both
    // required colons, so `- **Status** Done` parsed as Done. A parsed Done is
    // what closes a linked issue, so a typo was a close authorisation.
    // No document in this repository has ever used that spelling.
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sync-state-nodelim-"));
    fs.mkdirSync(path.join(temp, "docs/planning/issues"), { recursive: true });
    fs.writeFileSync(
      path.join(temp, "docs/planning/issues/ISS-998-nodelim.md"),
      "# ISS-998\n\n- **Status** Done — shipped\n- **GitHub**: #998\n",
    );
    const [spec] = planFromSpecs(temp);
    expect(spec?.status).toBe("(missing)");
    expect(spec?.classification).toBe("open");
  });

  it("still accepts both documented delimiters", () => {
    for (const line of ["- **Status**: Done", "- **Status:** Done"]) {
      const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sync-state-delim-"));
      fs.mkdirSync(path.join(temp, "docs/planning/issues"), { recursive: true });
      fs.writeFileSync(
        path.join(temp, "docs/planning/issues/ISS-997-delim.md"),
        `# ISS-997\n\n${line}\n`,
      );
      const [spec] = planFromSpecs(temp);
      expect(spec?.status, line).toBe("Done");
      expect(spec?.classification, line).toBe("done");
    }
  });

  it("claims the issue of every spec that names one, so nothing real is UNTRACKED", () => {
    // The regression: #125 sat in "1 open issue(s) have NO spec" while
    // docs/planning/issues/ISS-213-*.md linked it on line 6.
    const plan = planFromSpecs(root);
    const linked = linkedIssueNumbers(plan);
    expect(linked.has(125)).toBe(true);

    const open = new Map([[125, "ISS-213 — No way to revoke one user's sessions"]]);
    expect(untrackedIssues(plan, open)).toEqual([]);
  });

  it("still reports a genuinely unlinked open issue as untracked", () => {
    // The fix must not be "claim everything": an issue with no document is
    // exactly what this reporting exists for.
    const plan = planFromSpecs(root);
    const open = new Map([[4242, "no document anywhere"]]);
    expect(untrackedIssues(plan, open).map((issue) => issue.number)).toEqual([4242]);
  });
});

/**
 * `--apply` proposed a close for every `Done` spec regardless of remote state,
 * so the seven issues it had already closed came back as six `FAILED #n` lines
 * on the next run. A write failure reported for a non-problem trains the
 * operator to ignore the word FAILED.
 */
describe("ISS-166 follow-up: Done specs whose issue is already closed are settled", () => {
  const settledPlan = (): Parameters<typeof settleClosedIssues>[0] => [
    {
      id: "ISS-100",
      file: "docs/planning/issues/ISS-100-x.md",
      kind: "spec",
      githubIssue: 10,
      status: "Done",
      classification: "done",
      action: "close",
      reason: "spec is Done — safe to close",
    },
    {
      id: "ISS-101",
      file: "docs/planning/issues/ISS-101-x.md",
      kind: "spec",
      githubIssue: 11,
      status: "Done",
      classification: "done",
      action: "close",
      reason: "spec is Done — safe to close",
    },
    {
      id: "ISS-102",
      file: "docs/planning/issues/ISS-102-x.md",
      kind: "spec",
      githubIssue: 12,
      status: "Verification",
      classification: "verification",
      action: "report",
      reason: "Verification — confirm evidence, then close by hand",
    },
  ];

  it("demotes a close to synced when the issue is already closed", () => {
    const plan = settleClosedIssues(settledPlan(), new Map([[11, "still open"]]));
    expect(plan.find((spec) => spec.id === "ISS-100")?.action).toBe("synced");
    expect(plan.find((spec) => spec.id === "ISS-101")?.action).toBe("close");
    expect(plan.find((spec) => spec.id === "ISS-102")?.action).toBe("report");
  });

  it("leaves the plan untouched when gh could not be reached", () => {
    // An empty map means "unknown", not "everything is closed" — demoting on it
    // would silently stop the script from ever closing anything.
    const plan = settleClosedIssues(settledPlan(), new Map());
    expect(plan.filter((spec) => spec.action === "close")).toHaveLength(2);
  });

  it("leaves the plan untouched when the listing was capped", () => {
    // A truncated listing omits the tail, so a Done spec past the cutoff looks
    // closed. Absence must not settle a write when completeness is unknown.
    const plan = settleClosedIssues(settledPlan(), new Map([[11, "open"]]), false);
    expect(plan.filter((spec) => spec.action === "close")).toHaveLength(2);
    expect(plan.find((spec) => spec.id === "ISS-100")?.action).toBe("close");
  });

  it("warns instead of claiming a settled count when the listing is incomplete", () => {
    // The summary must not let an operator read "N already closed" as fact when
    // the set it was computed from is untrustworthy.
    const lines = formatPlan(settledPlan(), {
      apply: false,
      openIssues: new Map([[11, "open"]]),
      openIssuesIncomplete: true,
    });
    expect(lines.some((line) => line.includes("listing is incomplete"))).toBe(true);
    expect(lines.some((line) => line.includes("NOT inferred from absence"))).toBe(true);
  });

  it("renders an unlisted issue as unknown, not closed, on an incomplete listing", () => {
    // The row must not assert remote state the run never observed.
    const plan = settledPlan();
    const open = new Map([[11, "open"]]);
    const unknownRow = formatPlan(plan, {
      apply: false,
      openIssues: open,
      openIssuesIncomplete: true,
    }).find((line) => line.includes("ISS-100"));
    expect(unknownRow).toContain("unknown");
    expect(unknownRow).not.toContain("closed");

    // On a complete listing the same row is settled and may say closed.
    const [head, ...rest] = formatPlan(settleClosedIssues(plan, open), {
      apply: false,
      openIssues: open,
    });
    expect(head).toBeDefined();
    const closedRow = rest.concat(head!).find((line) => line.includes("ISS-100"));
    expect(closedRow).toContain("closed");

    // An observed open issue is open either way.
    const openRow = formatPlan(plan, {
      apply: false,
      openIssues: open,
      openIssuesIncomplete: true,
    }).find((line) => line.includes("ISS-101"));
    expect(openRow).toContain("open");
  });

  it("never demotes a spec that has no issue number", () => {
    const plan = settleClosedIssues(
      [{ ...settledPlan()[0]!, githubIssue: null, action: "skip" }],
      new Map([[99, "unrelated"]]),
    );
    expect(plan[0]?.action).toBe("skip");
  });

  it("reports the settled count without offering them as pending work", () => {
    const plan = settleClosedIssues(settledPlan(), new Map([[11, "open"]]));
    const lines = formatPlan(plan, { apply: false, openIssues: new Map([[11, "open"]]) });
    expect(lines[0]).toContain("1 to close");
    expect(lines[0]).toContain("1 already closed");
    expect(
      lines.some((line) => line.includes("1 Done spec(s) already have their issue closed: #10")),
    ).toBe(true);
  });

  it("adds no settled line when every Done spec is still open", () => {
    const lines = formatPlan(settledPlan(), {
      apply: false,
      openIssues: new Map([
        [10, "a"],
        [11, "b"],
      ]),
    });
    expect(lines.some((line) => line.includes("already have their issue closed"))).toBe(false);
  });
});
