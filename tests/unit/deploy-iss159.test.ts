import { describe, expect, it } from "vitest";
import {
  assertSafeTarget,
  databaseName,
  parseRestoreArgs,
  renderRestoreReport,
  withinTolerance,
} from "../../scripts/deploy/restore";
import {
  buildDrillSteps,
  isProductionPreview,
  parseDrillArgs,
  renderDrillReport,
} from "../../scripts/deploy/rollback-drill";
import { compareJournals, type JournalEntry } from "../../scripts/deploy/n1-check";

const entry = (idx: number, tag: string): JournalEntry => ({ idx, tag });

describe("restore args and safety (ISS-159)", () => {
  it("requires exactly one restore source", () => {
    expect(() => parseRestoreArgs([])).toThrow(/exactly one/);
    expect(() => parseRestoreArgs(["--from-branch", "br-1", "--from-dump", "x.dump"])).toThrow(
      /exactly one/,
    );
    expect(parseRestoreArgs(["--from-branch", "br-1"]).mode).toBe("branch");
    expect(parseRestoreArgs(["--from-dump", "x.dump"]).mode).toBe("dump");
  });

  it("validates tolerance and expected migration count", () => {
    expect(() => parseRestoreArgs(["--from-branch", "br-1", "--tolerance-pct", "-1"])).toThrow(
      /tolerance-pct/,
    );
    expect(() =>
      parseRestoreArgs(["--from-branch", "br-1", "--expected-migrations", "1.5"]),
    ).toThrow(/expected-migrations/);
    const parsed = parseRestoreArgs([
      "--from-branch",
      "br-1",
      "--tolerance-pct",
      "2",
      "--expected-migrations",
      "8",
      "--dry-run",
    ]);
    expect(parsed.tolerancePct).toBe(2);
    expect(parsed.expectedMigrations).toBe(8);
    expect(parsed.dryRun).toBe(true);
  });

  it("refuses the production endpoint unless forced", () => {
    const productionUrl = "postgres://user:secret@db.example/prod?sslmode=require";
    expect(databaseName(productionUrl)).toBe("prod");
    expect(
      assertSafeTarget({
        targetUrl: "postgres://user:other@db.example/prod",
        productionUrl,
        force: false,
      }),
    ).toMatchObject({ allowed: false });
    expect(
      assertSafeTarget({
        targetUrl: "postgres://user:other@db.example/prod",
        productionUrl,
        force: true,
      }),
    ).toMatchObject({ allowed: true });
    // A Neon branch has a different host and the same database name: safe to verify.
    expect(
      assertSafeTarget({
        targetUrl: "postgres://user:other@ep-branch.example/prod",
        productionUrl,
        force: false,
      }),
    ).toMatchObject({ allowed: true });
    expect(
      assertSafeTarget({
        targetUrl: "postgres://user:other@db.example/restore",
        productionUrl,
        force: false,
      }),
    ).toMatchObject({ allowed: true });
  });

  it("compares row counts with a percentage tolerance and a minimum of one row", () => {
    expect(withinTolerance(100, 104, 5)).toBe(true);
    expect(withinTolerance(100, 106, 5)).toBe(false);
    expect(withinTolerance(0, 1, 5)).toBe(true);
    expect(withinTolerance(0, 2, 5)).toBe(false);
    expect(withinTolerance(100, Number.NaN, 5)).toBe(false);
  });

  it("renders a pass/fail restore report without echoing a URL", () => {
    const report = renderRestoreReport({
      args: parseRestoreArgs(["--from-dump", "backup.dump", "--dry-run"]),
      target: "restore_scratch",
      startedAt: "2026-12-05T00:00:00.000Z",
      checks: [
        { name: "applied-migrations", ok: true, detail: "8/8 applied" },
        { name: "rows:orders", ok: false, detail: "10 rows; baseline 20" },
      ],
    });
    expect(report).toContain("# Restore drill — 2026-12-05");
    expect(report).toContain("| applied-migrations | PASS |");
    expect(report).toContain("| rows:orders | FAIL |");
    expect(report).not.toContain("postgres://");
  });
});

describe("N-1 migration compatibility (ISS-159)", () => {
  const previous = [entry(0, "0000_a"), entry(1, "0001_b")];

  it("accepts an exact prefix with expand-only additions", () => {
    const current = [...previous, entry(2, "0002_c")];
    const result = compareJournals(
      "v2",
      "v1",
      current,
      previous,
      new Map<string, "expand" | "contract" | null>([["0002_c", "expand"]]),
    );
    expect(result).toMatchObject({ compatible: true, prefix: true, nonExpand: [] });
    expect(result.added).toEqual(["0002_c"]);
  });

  it("rejects a journal that rewrote history", () => {
    const current = [entry(0, "0000_a"), entry(1, "0001_changed"), entry(2, "0002_c")];
    const result = compareJournals(
      "v2",
      "v1",
      current,
      previous,
      new Map<string, "expand" | "contract" | null>([["0002_c", "expand"]]),
    );
    expect(result.prefix).toBe(false);
    expect(result.compatible).toBe(false);
  });

  it("rejects a contract migration between the two tags", () => {
    const current = [...previous, entry(2, "0002_c")];
    const result = compareJournals(
      "v2",
      "v1",
      current,
      previous,
      new Map<string, "expand" | "contract" | null>([["0002_c", "contract"]]),
    );
    expect(result.nonExpand).toEqual(["0002_c"]);
    expect(result.compatible).toBe(false);
  });

  it("allows a frozen legacy migration without a phase marker", () => {
    const current = [...previous, entry(2, "0003_minor_micromax")];
    const result = compareJournals(
      "v2",
      "v1",
      current,
      previous,
      new Map<string, "expand" | "contract" | null>([["0003_minor_micromax", null]]),
    );
    expect(result.compatible).toBe(true);
  });
});

describe("rollback drill planner (ISS-159)", () => {
  it("requires the tag, previous tag and preview URL", () => {
    expect(() => parseDrillArgs(["--tag", "v2"])).toThrow(/required/);
    const parsed = parseDrillArgs([
      "--tag",
      "v2",
      "--previous",
      "v1",
      "--preview-url",
      "https://preview.example",
    ]);
    expect(parsed.dryRun).toBe(true);
    expect(parsed.target).toBe("previous");
  });

  it("refuses a preview that resolves to the production origin", () => {
    expect(isProductionPreview("https://www.bretu.dev/checkout", ["https://www.bretu.dev"])).toBe(
      true,
    );
    expect(isProductionPreview("https://preview.example", ["https://www.bretu.dev"])).toBe(false);
    expect(isProductionPreview("not-a-url", ["https://www.bretu.dev"])).toBe(true);
  });

  it("plans rollback validation and preview smoke without promoting production", () => {
    const args = parseDrillArgs([
      "--tag",
      "v2",
      "--previous",
      "v1",
      "--preview-url",
      "https://preview.example",
      "--execute",
    ]);
    const steps = buildDrillSteps(args);
    expect(steps.map((step) => step.name)).toEqual(["rollback-dry-run", "smoke-preview"]);
    expect(steps[0]!.args).toContain("--dry-run");
    expect(steps[1]!.args).toContain("https://preview.example");
  });

  it("renders the rehearsal result", () => {
    const report = renderDrillReport({
      args: parseDrillArgs([
        "--tag",
        "v2",
        "--previous",
        "v1",
        "--preview-url",
        "https://preview.example",
      ]),
      startedAt: "2026-12-05T00:00:00.000Z",
      results: [
        { name: "rollback-dry-run", ok: true, detail: "would promote dpl_prev" },
        { name: "smoke-preview", ok: true, detail: "status 200" },
      ],
    });
    expect(report).toContain("# Rollback drill — 2026-12-05");
    expect(report).toContain("| rollback-dry-run | PASS |");
    expect(report).toContain("not a production promotion");
  });
});
