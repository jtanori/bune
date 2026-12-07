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
    withSpecs(
      { "ISS-114-marketing-and-seo-features.md": "# ISS-114: X\n- **GitHub**: #15" },
      (dir) => {
        expect(findSpecFile(dir, "ISS-114")).toBe(
          path.join(dir, "ISS-114-marketing-and-seo-features.md"),
        );
        expect(findSpecFile(dir, "iss-114")).toBe(
          path.join(dir, "ISS-114-marketing-and-seo-features.md"),
        );
      },
    );
  });

  it("resolves by GitHub issue number", () => {
    withSpecs(
      { "ISS-114-marketing-and-seo-features.md": "# ISS-114: X\n- **GitHub**: #15" },
      (dir) => {
        expect(findSpecFile(dir, "15")).toBe(
          path.join(dir, "ISS-114-marketing-and-seo-features.md"),
        );
        expect(findSpecFile(dir, "16")).toBeNull();
      },
    );
  });

  it("returns null for unknown identifiers", () => {
    withSpecs({ "ISS-114-marketing-and-seo-features.md": "# ISS-114: X" }, (dir) => {
      expect(findSpecFile(dir, "ISS-999")).toBeNull();
    });
  });
});

/**
 * Bulk sync used to be all-or-nothing: the read for every target happened before
 * the write loop, and one `process.exit(1)` on a bad read discarded the plans that
 * had already been verified. A markdown-link reference to a deleted issue was
 * enough to make `--all` a no-op.
 *
 * The CLI is exercised as a subprocess with a `gh` shim on PATH, because the exit
 * code and the "other targets still synced" property are the behaviour under test,
 * and neither is observable from a unit call.
 */
describe("sync-issue-plans: one unreadable target does not stop the run", () => {
  it("still syncs the readable targets and exits non-zero", async () => {
    const { spawnSync } = await import("node:child_process");
    const repoRoot = path.resolve(__dirname, "../..");
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sync-plans-bulk-"));
    const bin = path.join(temp, "bin");
    // SPECS_DIR is the repo-relative `docs/planning/issues`, so the fixture runs
    // in its own cwd rather than overriding a constant for the test's sake.
    const specs = path.join(temp, "docs/planning/issues");
    fs.mkdirSync(bin, { recursive: true });
    fs.mkdirSync(specs, { recursive: true });

    // 901 is unreadable (404), 902 is fine. Both are real spec files.
    for (const [id, issue] of [
      ["ISS-901", 901],
      ["ISS-902", 902],
    ] as const) {
      fs.writeFileSync(
        path.join(specs, `${id}-fixture.md`),
        `# ${id}: fixture\n\n- **Issue**: ${id}\n- **Status**: Open\n- **GitHub**: #${issue}\n`,
      );
    }

    // gh shim: `gh api .../issues/901` fails, everything else succeeds.
    const shim = `#!/bin/sh
case "$*" in
  *"issues?state=open"*) echo '[]' ;;
  *"/issues/901"*) echo "HTTP 404: Not Found" >&2; exit 1 ;;
  *"/issues/902"*) echo '{"body":"- **Status**: Open"}' ;;
  *) echo '{}' ;;
esac
`;
    fs.writeFileSync(path.join(bin, "gh"), shim, { mode: 0o755 });

    const result = spawnSync(
      path.join(repoRoot, "node_modules/.bin/tsx"),
      [
        path.join(repoRoot, "scripts/sync-issue-plans.ts"),
        "ISS-901",
        "ISS-902",
        "--apply",
        "--force",
      ],
      {
        cwd: temp,
        encoding: "utf8",
        env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` },
      },
    );
    const out = `${result.stdout}${result.stderr}`;

    // The readable target was still pushed...
    expect(out).toMatch(/#902: body synced/);
    // ...the unreadable one was named rather than silently dropped...
    expect(out).toMatch(/ISS-901\S* \(#901, HTTP 404\)/);
    // ...and the run reports that it was incomplete.
    expect(result.status).not.toBe(0);
  }, 60000);
});
