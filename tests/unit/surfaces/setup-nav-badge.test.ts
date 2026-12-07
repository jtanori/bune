import { describe, expect, it } from "vitest";
import { setupNavigationBadge } from "@/components/surfaces/admin/setup-nav-badge";

const labels = {
  incomplete: "Finish setup",
  complete: "Complete",
  unknown: "Status unavailable",
};

describe("setupNavigationBadge (ISS-216: three setup states)", () => {
  it("flags unfinished setup as incomplete", () => {
    expect(setupNavigationBadge({ ok: true, complete: false }, labels)).toEqual({
      state: "incomplete",
      label: "Finish setup",
    });
  });

  it("reports finished setup as complete", () => {
    expect(setupNavigationBadge({ ok: true, complete: true }, labels)).toEqual({
      state: "complete",
      label: "Complete",
    });
  });

  it("never reports a failed read as complete", () => {
    // The bug this guards: `.catch(() => false)` collapsed a failed read into
    // "not incomplete", which renders as "nothing to do" — reassuring and wrong.
    const badge = setupNavigationBadge({ ok: false }, labels);
    expect(badge).toEqual({ state: "unknown", label: "Status unavailable" });
    expect(badge.state).not.toBe("complete");
  });

  it("keeps incomplete and unknown distinct, not both 'a problem'", () => {
    const incomplete = setupNavigationBadge({ ok: true, complete: false }, labels);
    const unknown = setupNavigationBadge({ ok: false }, labels);
    expect(incomplete.state).not.toBe(unknown.state);
    expect(incomplete.label).not.toBe(unknown.label);
  });

  it("returns a label for every state so nothing renders as a bare dot", () => {
    for (const outcome of [
      { ok: true as const, complete: false },
      { ok: true as const, complete: true },
      { ok: false as const },
    ]) {
      const badge = setupNavigationBadge(outcome, labels);
      expect(badge.label.trim().length).toBeGreaterThan(0);
    }
  });
});
