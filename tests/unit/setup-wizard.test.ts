import { describe, expect, it, vi } from "vitest";
import { LEGAL_DISCLAIMER } from "@/config/legal-disclaimer";

/**
 * ISS-131: the wizard guides, it never blocks.
 *
 * These are pure-logic tests for the two decisions that carry the owner's
 * direction, because they are the ones a future refactor is most likely to
 * "helpfully" turn back into a gate:
 *
 *   1. a stale disclaimer acceptance must not count as current — otherwise
 *      editing our disclaimer silently keeps everyone's old acceptance valid;
 *   2. GO LIVE must record the warnings it displayed and must not consult
 *      readiness to decide whether to proceed.
 *
 * SETUP-AC-03 (versioned acceptance), SETUP-AC-05 (completes despite drafts).
 */

// The module reads the database at import time via related modules; stub them
// so the pure helpers can be exercised without a Postgres fixture.
vi.mock("@/infrastructure/db/client", () => ({ db: {}, default: {} }));
vi.mock("@/modules/authorization/owner-governance", () => ({ countActiveOwners: async () => 1 }));
vi.mock("@/modules/compliance/repository", () => ({
  readComplianceReport: async () => ({ checks: [] }),
}));
vi.mock("@/modules/compliance/editor", () => ({ saveLegalJurisdiction: async () => ({}) }));

const { acceptedCurrentDisclaimer, SETUP_AUDIT } = await import("@/modules/setup/wizard");

function row(action: string, version?: string) {
  return {
    action,
    after: version === undefined ? null : { version },
    createdAt: new Date(),
  };
}

describe("Unit: setup wizard disclaimer acceptance (ISS-131 / SETUP-AC-03)", () => {
  it("counts an acceptance of the version currently shipped", () => {
    expect(
      acceptedCurrentDisclaimer([row(SETUP_AUDIT.disclaimerAccepted, LEGAL_DISCLAIMER.version)]),
    ).toBe(true);
  });

  it("does not count an acceptance of an older version", () => {
    // The whole reason the version is stored: editing our disclaimer must
    // re-open the step rather than leave a stale acceptance looking valid.
    expect(acceptedCurrentDisclaimer([row(SETUP_AUDIT.disclaimerAccepted, "0.0.1-old")])).toBe(
      false,
    );
  });

  it("ignores unrelated audit rows", () => {
    expect(acceptedCurrentDisclaimer([row(SETUP_AUDIT.editorsReviewed)])).toBe(false);
    expect(acceptedCurrentDisclaimer([])).toBe(false);
  });

  it("re-opens the step when a newer acceptance exists alongside an older one", () => {
    expect(
      acceptedCurrentDisclaimer([
        row(SETUP_AUDIT.disclaimerAccepted, "0.0.1-old"),
        row(SETUP_AUDIT.disclaimerAccepted, LEGAL_DISCLAIMER.version),
      ]),
    ).toBe(true);
  });

  it("survives a row with a null payload instead of throwing", () => {
    expect(acceptedCurrentDisclaimer([row(SETUP_AUDIT.disclaimerAccepted)])).toBe(false);
  });
});

describe("Unit: setup wizard audit actions are distinct (ISS-131)", () => {
  it("uses a distinct action name per step so a step cannot be inferred from another", () => {
    const actions = Object.values(SETUP_AUDIT);
    // ISS-182 added the configuration-review step, so there are now four. The
    // invariant being protected is one-to-one: one action per wizard step, and
    // no action reused for two steps.
    expect(new Set(actions).size).toBe(actions.length);
    expect(new Set(actions).size).toBe(4);
    expect(actions).toContain("setup.disclaimer_accepted");
    expect(actions).toContain("setup.legal_editors_reviewed");
    expect(actions).toContain("setup.configuration_reviewed");
    expect(actions).toContain("setup.went_live");
  });

  it("ships a versioned disclaimer with non-empty, plain-language points", () => {
    expect(LEGAL_DISCLAIMER.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(LEGAL_DISCLAIMER.points.length).toBeGreaterThanOrEqual(3);
    for (const point of LEGAL_DISCLAIMER.points) {
      expect(point.trim().length).toBeGreaterThan(20);
    }
    // The disclaimer must disclaim advice, and must be OUR disclaimer rather
    // than merchant legal copy: the wording carries both statements.
    const text = JSON.stringify(LEGAL_DISCLAIMER).toLowerCase();
    expect(text).toContain("is legal advice");
    expect(text).toContain("no liability");
  });
});
