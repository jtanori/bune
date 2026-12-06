import { describe, expect, it, vi } from "vitest";
import {
  assertSafeTarget,
  buildConnectionUriPath,
  databaseIdentity,
  databaseName,
  parseRestoreArgs,
  pgEnvironment,
  productionDatabaseUrl,
  redactSecrets,
  renderRestoreReport,
  resolveBranchUrl,
  validateBaseline,
  withinTolerance,
} from "../../scripts/deploy/restore";
import {
  buildDrillSteps,
  drillStateDir,
  fetchDeploymentSha,
  isProductionPreview,
  parseDrillArgs,
  renderDrillReport,
} from "../../scripts/deploy/rollback-drill";
import { compareJournals, type JournalEntry } from "../../scripts/deploy/n1-check";

const entry = (idx: number, tag: string): JournalEntry => ({ idx, tag });
const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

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
      "--neon-database",
      "neondb",
      "--neon-role",
      "owner",
      "--neon-pooled",
      "--dry-run",
    ]);
    expect(parsed.tolerancePct).toBe(2);
    expect(parsed.expectedMigrations).toBe(8);
    expect(parsed.neonDatabase).toBe("neondb");
    expect(parsed.neonRole).toBe("owner");
    expect(parsed.neonPooled).toBe(true);
    expect(parsed.dryRun).toBe(true);
  });

  it("canonicalizes pooled/direct Neon endpoints", () => {
    expect(databaseIdentity("postgres://u:p@ep-x-pooler.us-east-2.aws.neon.tech/neondb")).toEqual({
      host: "ep-x.us-east-2.aws.neon.tech",
      database: "neondb",
    });
    expect(databaseIdentity("postgres://u:p@ep-x.us-east-2.aws.neon.tech/neondb")).toEqual({
      host: "ep-x.us-east-2.aws.neon.tech",
      database: "neondb",
    });
    expect(databaseName("postgres://user:secret@db.example/prod?sslmode=require")).toBe("prod");
  });

  it("refuses the production endpoint in either pooled/direct form unless forced", () => {
    const production = "postgres://u:p@ep-x.us-east-2.aws.neon.tech/neondb?sslmode=require";
    const pooled = "postgres://u:p@ep-x-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
    expect(
      assertSafeTarget({ targetUrl: pooled, productionUrl: production, force: false }),
    ).toMatchObject({ allowed: false });
    expect(
      assertSafeTarget({ targetUrl: production, productionUrl: pooled, force: false }),
    ).toMatchObject({ allowed: false });
    expect(
      assertSafeTarget({ targetUrl: pooled, productionUrl: production, force: true }),
    ).toMatchObject({ allowed: true });
    // A Neon branch is a different endpoint with the same database name.
    expect(
      assertSafeTarget({
        targetUrl: "postgres://u:p@ep-branch.us-east-2.aws.neon.tech/neondb",
        productionUrl: production,
        force: false,
      }),
    ).toMatchObject({ allowed: true });
  });

  it("fails closed when production identity is missing for execution", () => {
    expect(
      assertSafeTarget({
        targetUrl: "postgres://u:p@scratch.example/restore",
        productionUrl: undefined,
        force: false,
        requireProduction: true,
      }),
    ).toMatchObject({ allowed: false });
    expect(
      assertSafeTarget({
        targetUrl: "postgres://u:p@scratch.example/restore",
        productionUrl: undefined,
        force: false,
        requireProduction: false,
      }),
    ).toMatchObject({ allowed: true });
  });

  it("recognizes the unpooled-only production configuration", () => {
    expect(productionDatabaseUrl({ PROD_DATABASE_URL_UNPOOLED: "postgres://u:p@direct/app" })).toBe(
      "postgres://u:p@direct/app",
    );
    expect(productionDatabaseUrl({ DATABASE_URL_UNPOOLED: "postgres://u:p@direct/app" })).toBe(
      "postgres://u:p@direct/app",
    );
  });

  it("passes credentials through PG* variables and redacts error text", () => {
    const env = pgEnvironment("postgres://user:p%40ss@db.example:5432/app?sslmode=require");
    expect(env).toMatchObject({
      PGHOST: "db.example",
      PGPORT: "5432",
      PGDATABASE: "app",
      PGUSER: "user",
      PGPASSWORD: "p@ss",
      PGSSLMODE: "require",
    });
    const redacted = redactSecrets(
      "pg_restore failed for postgres://user:secret@db.example/app PGPASSWORD=secret",
    );
    expect(redacted).not.toContain("secret");
    expect(redacted).toContain("postgres://user:***@");
  });

  it("validates the baseline shape before using it as evidence", () => {
    expect(validateBaseline({ orders: 10, bookings: 2 })).toEqual({ orders: 10, bookings: 2 });
    expect(() => validateBaseline({ orders: -1 })).toThrow(/non-negative/);
    expect(() => validateBaseline({})).toThrow(/at least one/);
    expect(() => validateBaseline(null)).toThrow(/JSON object/);
  });

  it("compares row counts with a percentage tolerance and a minimum of one row", () => {
    expect(withinTolerance(100, 104, 5)).toBe(true);
    expect(withinTolerance(100, 106, 5)).toBe(false);
    expect(withinTolerance(0, 1, 5)).toBe(true);
    expect(withinTolerance(0, 2, 5)).toBe(false);
    expect(withinTolerance(100, Number.NaN, 5)).toBe(false);
  });

  it("never renders an empty check set as PASS", () => {
    const args = parseRestoreArgs(["--from-dump", "backup.dump"]);
    const empty = renderRestoreReport({
      args,
      target: "restore_scratch",
      startedAt: "2026-12-05T00:00:00.000Z",
      checks: [],
    });
    expect(empty).toContain("**Result**: FAIL");

    const plan = renderRestoreReport({
      args: parseRestoreArgs(["--from-dump", "backup.dump", "--dry-run"]),
      target: "restore_scratch",
      startedAt: "2026-12-05T00:00:00.000Z",
      checks: [
        { name: "plan", ok: true, detail: "plan" },
        { name: "production-guard", ok: true, detail: "guarded" },
      ],
    });
    expect(plan).toContain("**Result**: PLAN");
    expect(plan).not.toContain("postgres://");
  });

  it("uses the project-scoped Neon connection URI endpoint", async () => {
    const path = buildConnectionUriPath("proj", "br-1", {
      databaseName: "neondb",
      roleName: "owner",
      pooled: false,
    });
    expect(path).toBe(
      "/projects/proj/connection_uri?branch_id=br-1&database_name=neondb&role_name=owner&pooled=false",
    );

    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      calls.push(String(input));
      return calls.length === 1
        ? jsonResponse({ branch: { current_state: "ready" } })
        : jsonResponse({ uri: "postgres://user:secret@branch.example/neondb" });
    }) as unknown as typeof fetch;
    const uri = await resolveBranchUrl(
      "br-1",
      { NEON_API_KEY: "key", NEON_PROJECT_ID: "proj" },
      fetchImpl,
      { databaseName: "neondb", roleName: "owner", pooled: false },
    );
    expect(uri).toBe("postgres://user:secret@branch.example/neondb");
    expect(calls[0]).toContain("/projects/proj/branches/br-1");
    expect(calls[1]).toContain("/projects/proj/connection_uri?");
    expect(calls[1]).toContain("branch_id=br-1");
    expect(calls[1]).toContain("database_name=neondb");
    expect(calls[1]).toContain("role_name=owner");
    expect(calls[1]).toContain("pooled=false");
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
  const baseArgs = [
    "--tag",
    "v2",
    "--previous",
    "v1",
    "--previous-deployment-id",
    "dpl_prev",
    "--preview-deployment-id",
    "dpl_preview",
    "--preview-url",
    "https://preview.example",
  ];

  it("requires the previous deployment ID to bind the rehearsal", () => {
    expect(() =>
      parseDrillArgs(["--tag", "v2", "--previous", "v1", "--preview-url", "https://p"]),
    ).toThrow(/previous-deployment-id/);
    const parsed = parseDrillArgs(baseArgs);
    expect(parsed.target).toBe("dpl_prev");
    expect(parsed.dryRun).toBe(true);
  });

  it("refuses a preview that resolves to the production origin", () => {
    expect(isProductionPreview("https://www.bretu.dev/checkout", ["https://www.bretu.dev"])).toBe(
      true,
    );
    expect(isProductionPreview("https://preview.example", ["https://www.bretu.dev"])).toBe(false);
    expect(isProductionPreview("not-a-url", ["https://www.bretu.dev"])).toBe(true);
  });

  it("binds the previous deployment and isolates smoke state", () => {
    const steps = buildDrillSteps(parseDrillArgs([...baseArgs, "--execute"]));
    const rollback = steps.find((step) => step.name === "rollback-dry-run")!;
    expect(rollback.args).toContain("dpl_prev");
    expect(rollback.args).toContain("--dry-run");
    expect(rollback.env?.RELEASE_STATE_DIR).toBe(drillStateDir());
    const smoke = steps.find((step) => step.name === "smoke-preview")!;
    expect(smoke.args).toContain("https://preview.example");
    expect(smoke.env?.RELEASE_STATE_DIR).toBe(drillStateDir());
    expect(smoke.env?.RELEASE_STATE_DIR).toContain("drills");
  });

  it("verifies the preview deployment revision through Vercel metadata", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ meta: { githubCommitSha: "abc123" } }),
    ) as unknown as typeof fetch;
    expect(await fetchDeploymentSha("dpl_preview", { VERCEL_TOKEN: "t" }, fetchImpl)).toBe(
      "abc123",
    );
    expect(await fetchDeploymentSha("dpl_preview", {}, fetchImpl)).toBeNull();
  });

  it("renders the bound rehearsal result", () => {
    const report = renderDrillReport({
      args: parseDrillArgs(baseArgs),
      previousSha: "abc123",
      startedAt: "2026-12-05T00:00:00.000Z",
      results: [
        { name: "preview-revision", ok: true, detail: "abc123" },
        { name: "rollback-dry-run", ok: true, detail: "would promote dpl_prev" },
      ],
    });
    expect(report).toContain("# Rollback drill — 2026-12-05");
    expect(report).toContain("**Previous deployment**: dpl_prev");
    expect(report).toContain("**Preview deployment**: dpl_preview");
    expect(report).toContain("**Previous SHA**: abc123");
    expect(report).toContain("**Result**: PLAN");
    expect(report).toContain("not a production");
  });
});
