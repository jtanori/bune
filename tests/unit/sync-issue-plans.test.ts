import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildSyncBody,
  findSpecFile,
  hasDrift,
  isSyncedBody,
  parseGitHubIssue,
  parseStatus,
  parseTitle,
} from "../../scripts/sync-issue-plans";

describe("sync-issue-plans: parse helpers", () => {
  it("extracts the GitHub issue number from the spec metadata line", () => {
    const body = [
      "# ISS-114: Marketing & SEO",
      "- **Status**: Ready",
      "- **GitHub**: #15",
      "- **Epic**: EPIC-011",
    ].join("\n");
    expect(parseGitHubIssue(body)).toBe(15);
  });

  it("returns null when the spec has no GitHub number", () => {
    expect(parseGitHubIssue("# ISS-XXX\n- **Status**: Open")).toBeNull();
  });

  it("extracts status and title", () => {
    const body = "# ISS-121: Seed users\n- **Status**: Done (2026-12-03)";
    expect(parseStatus(body)).toBe("Done (2026-12-03)");
    expect(parseTitle(body)).toBe("ISS-121: Seed users");
  });

  it("falls back gracefully on missing metadata", () => {
    expect(parseStatus("# nothing here")).toBe("unknown");
    expect(parseTitle("no heading")).toBe("Untitled spec");
  });
});

describe("sync-issue-plans: body builder + drift guard", () => {
  const spec = "# ISS-114: X\n\n- **Status**: Ready\n\n## Problem\nY";

  it("wraps the spec in the marker + provenance block", () => {
    const body = buildSyncBody(spec, "ISS-114", "Ready");
    expect(body).toContain("<!-- synced-by: sync-issue-plans -->");
    expect(body).toContain("docs/planning/issues/ISS-114-*.md");
    expect(body).toContain("**Ready**");
    expect(body).toContain(spec);
  });

  it("detects previously synced bodies via the marker", () => {
    const synced = buildSyncBody(spec, "ISS-114", "Ready");
    expect(isSyncedBody(synced)).toBe(true);
    expect(isSyncedBody("hand-written body")).toBe(false);
  });

  it("never flags drift for empty or synced remote bodies", () => {
    expect(hasDrift("")).toBe(false);
    expect(hasDrift("   \n ")).toBe(false);
    expect(hasDrift(buildSyncBody(spec, "ISS-114", "Ready"))).toBe(false);
  });

  it("flags drift for unsynced non-empty remote bodies (protects other agents' edits)", () => {
    expect(hasDrift("another agent rewrote this issue")).toBe(true);
  });
});

describe("sync-issue-plans: spec resolution", () => {
  function withSpecs(files: Record<string, string>, run: (dir: string) => void) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sync-plans-"));
    for (const [name, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), content);
    }
    try {
      run(dir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("resolves by spec-id prefix on the filename", () => {
    withSpecs({ "ISS-114-marketing-and-seo-features.md": "# ISS-114: X\n- **GitHub**: #15" }, (dir) => {
      expect(findSpecFile(dir, "ISS-114")).toBe(path.join(dir, "ISS-114-marketing-and-seo-features.md"));
      expect(findSpecFile(dir, "iss-114")).toBe(path.join(dir, "ISS-114-marketing-and-seo-features.md"));
    });
  });

  it("resolves by GitHub issue number", () => {
    withSpecs({ "ISS-114-marketing-and-seo-features.md": "# ISS-114: X\n- **GitHub**: #15" }, (dir) => {
      expect(findSpecFile(dir, "15")).toBe(path.join(dir, "ISS-114-marketing-and-seo-features.md"));
      expect(findSpecFile(dir, "16")).toBeNull();
    });
  });

  it("returns null for unknown identifiers", () => {
    withSpecs({ "ISS-114-marketing-and-seo-features.md": "# ISS-114: X" }, (dir) => {
      expect(findSpecFile(dir, "ISS-999")).toBeNull();
    });
  });
});
