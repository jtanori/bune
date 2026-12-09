import { describe, expect, it } from "vitest";
import {
  isAllowlisted,
  scanText,
  stripComments,
  type AllowlistEntry,
} from "../../scripts/audit/design-system";

describe("design-system static gate rules", () => {
  it("strips comments before scanning prose", () => {
    expect(stripComments("// bg-zinc-900\ntext-fg-default")).not.toContain("bg-zinc-900");
    expect(stripComments("/* dark:bg-black */ text-fg-default")).not.toContain("dark:");
  });

  it("counts palette classes, dark variants, raw elements, and inline styles", () => {
    const source = [
      '<button className="bg-zinc-900 text-white dark:bg-black" style={{ width: 1 }}>',
      '<input className="border-zinc-200" />',
    ].join("\n");
    expect(scanText("palette", source).count).toBe(2);
    expect(scanText("dark", source).count).toBe(1);
    expect(scanText("raw-element", source).count).toBe(2);
    expect(scanText("inline-style", source).count).toBe(1);
  });

  it("ignores prose names in comments and only counts executable lines", () => {
    const source = '// no dark: variants or bg-zinc-900 here\n<p className="text-fg-default" />';
    expect(scanText("palette", source).count).toBe(0);
    expect(scanText("dark", source).count).toBe(0);
  });
});

describe("design-system allowlist bounds", () => {
  const entry: AllowlistEntry = {
    file: "src/components/legacy.tsx",
    rule: "palette",
    max: 2,
    reason: "test",
    reviewedAt: "2026-12-09",
    expires: "2026-12-31",
  };

  it("allows the recorded count and rejects growth", () => {
    expect(isAllowlisted(entry, 2, 0, "2026-12-09")).toBe(true);
    expect(isAllowlisted(entry, 3, 0, "2026-12-09")).toBe(false);
    expect(isAllowlisted(undefined, 0)).toBe(false);
  });

  it("treats an expired allowlist entry as absent", () => {
    expect(isAllowlisted(entry, 2, 0, "2027-01-01")).toBe(false);
  });

  it("bounds surface line counts separately", () => {
    const surface: AllowlistEntry = {
      file: "src/components/surfaces/legacy.tsx",
      rule: "surface-size",
      max: 1,
      maxLines: 260,
      reason: "test",
      reviewedAt: "2026-12-09",
    };
    expect(isAllowlisted(surface, 1, 260, "2026-12-09")).toBe(true);
    expect(isAllowlisted(surface, 1, 261, "2026-12-09")).toBe(false);
  });
});
