import { describe, it, expect } from "vitest";
import { LEGAL_DISCLAIMER } from "@/config/legal-disclaimer";

describe("first-run legal disclaimer (ISS-131)", () => {
  it("is versioned so the wizard can record which wording was accepted", () => {
    expect(LEGAL_DISCLAIMER.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("states the responsibility transfer explicitly", () => {
    const text = LEGAL_DISCLAIMER.points.join(" ").toLowerCase();
    expect(text).toContain("responsible");
    expect(text).toContain("does not review");
    expect(text).toContain("is legal advice");
    expect(text).toContain("no liability");
  });

  it("never claims the drafts are legally sufficient", () => {
    const text = LEGAL_DISCLAIMER.points.join(" ").toLowerCase();
    expect(text).toContain("draft");
    expect(text).not.toContain("certified");
    expect(text).not.toContain("guarantee");
  });
});
