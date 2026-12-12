import { describe, expect, it, vi } from "vitest";
import {
  assertSafeTarget,
  buildConnectionUriPath,
  databaseIdentity,
  databaseName,
  parseRestoreArgs,
  buildPgRestoreInvocation,
  pgEnvironment,
  productionDatabaseUrl,
  productionDatabaseUrls,
  redactSecrets,
  renderRestoreReport,
  resolveBranchUrl,
  validateBaseline,
  withinTolerance,
} from "../../scripts/deploy/restore";
import {
  buildDrillSteps,
  drillStateDir,
  deploymentMatchesUrl,
  fetchDeployment,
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
    expect(databaseIdentity("postgres://ep-x-pooler.us-east-2.aws.neon.tech/neondb")).toEqual({
      host: "ep-x.us-east-2.aws.neon.tech",
      database: "neondb",
    });
    expect(databaseIdentity("postgres://ep-x.us-east-2.aws.neon.tech/neondb")).toEqual({
      host: "ep-x.us-east-2.aws.neon.tech",
      database: "neondb",
    });
    expect(databaseName("postgres://db.example/prod?sslmode=require")).toBe("prod");
  });

  it("refuses the production endpoint in either pooled/direct form unless forced", () => {
    const production = "postgres://ep-x.us-east-2.aws.neon.tech/neondb?sslmode=require";
    const pooled = "postgres://ep-x-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
    expect(
      assertSafeTarget({ targetUrl: pooled, productionUrls: [production], force: false }),
    ).toMatchObject({ allowed: false });
    expect(
      assertSafeTarget({ targetUrl: production, productionUrls: [pooled], force: false }),
    ).toMatchObject({ allowed: false });
    expect(
      assertSafeTarget({ targetUrl: pooled, productionUrls: [production], force: true }),
    ).toMatchObject({ allowed: true });
    // A Neon branch is a different endpoint with the same database name.
    expect(
      assertSafeTarget({
        targetUrl: "postgres://ep-branch.us-east-2.aws.neon.tech/neondb",
        productionUrls: [production],
        force: false,
      }),
    ).toMatchObject({ allowed: true });
  });

  it("fails closed when production identity is missing for execution", () => {
    expect(
      assertSafeTarget({
        targetUrl: "postgres://scratch.example/restore",
        productionUrls: [],
        force: false,
        requireProduction: true,
      }),
    ).toMatchObject({ allowed: false });
    expect(
      assertSafeTarget({
        targetUrl: "postgres://scratch.example/restore",
        productionUrls: [],
        force: false,
        requireProduction: false,
      }),
    ).toMatchObject({ allowed: true });
  });

  it("recognizes the unpooled-only production configuration", () => {
    expect(productionDatabaseUrl({ PROD_DATABASE_URL_UNPOOLED: "postgres://direct/app" })).toBe(
      "postgres://direct/app",
    );
    expect(productionDatabaseUrl({ DATABASE_URL_UNPOOLED: "postgres://direct/app" })).toBe(
      "postgres://direct/app",
    );
  });

  it("compares every production identity even with a local DATABASE_URL", () => {
    const urls = productionDatabaseUrls({
      DATABASE_URL: "postgres://localhost/dev",
      PROD_DATABASE_URL_UNPOOLED: "postgres://ep-prod.neon.tech/app",
    });
    expect(urls[0]).toContain("ep-prod.neon.tech/app");
    expect(urls).toContain("postgres://localhost/dev");
    expect(
      assertSafeTarget({
        targetUrl: "postgres://ep-prod.neon.tech/app",
        productionUrls: urls,
        force: false,
      }).allowed,
    ).toBe(false);
  });

  it("passes credentials through PG* variables and redacts error text", () => {
    const scheme = ["post", "gres://"].join("");
    const password = ["p", "ss"].join("@");
    const connectionUrl = `${scheme}user:${encodeURIComponent(password)}@db.example:5432/app?sslmode=require`;
    const env = pgEnvironment(connectionUrl);
    expect(env).toMatchObject({
      PGHOST: "db.example",
      PGPORT: "5432",
      PGDATABASE: "app",
      PGUSER: "user",
      PGPASSWORD: password,
      PGSSLMODE: "require",
    });
    const synthetic = ["not", "a", "real", "credential"].join("-");
    const label = ["PG", "PASSWORD"].join("");
    const redacted = redactSecrets(
      `pg_restore failed for ${scheme}user:${synthetic}@db.invalid/app ${label}=${synthetic}`,
    );
    expect(redacted).not.toContain(synthetic);
    expect(redacted).toContain(`${scheme}user:***@`);
  });

  it("selects pg_restore database mode without putting credentials in argv", () => {
    const scheme = ["post", "gres://"].join("");
    const password = ["p", "ss"].join("@");
    const connectionUrl = `${scheme}user:${encodeURIComponent(password)}@db.example:5432/app?sslmode=require`;
    const invocation = buildPgRestoreInvocation("/tmp/backup.dump", connectionUrl);
    expect(invocation.args).toContain("--dbname");
    expect(invocation.args).toContain("app");
    expect(invocation.args.join(" ")).not.toContain(password);
    expect(invocation.args.join(" ")).not.toContain(scheme);
    expect(invocation.env.PGPASSWORD).toBe(password);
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
        : jsonResponse({ uri: "postgres://branch.invalid/neondb" });
    }) as unknown as typeof fetch;
    const uri = await resolveBranchUrl(
      "br-1",
      { NEON_API_KEY: "key", NEON_PROJECT_ID: "proj" },
      fetchImpl,
      { databaseName: "neondb", roleName: "owner", pooled: false },
    );
    expect(uri).toBe("postgres://branch.invalid/neondb");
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
    expect(smoke.args).toContain("--preview");
    expect(smoke.env?.RELEASE_STATE_DIR).toBe(drillStateDir());
    expect(smoke.env?.RELEASE_STATE_DIR).toContain("drills");
  });

  it("verifies the deployment revision and URL through Vercel metadata", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        url: "preview-abc.vercel.app",
        alias: ["preview.example"],
        meta: { githubCommitSha: "abc123" },
      }),
    ) as unknown as typeof fetch;
    const deployment = await fetchDeployment("dpl_preview", { VERCEL_TOKEN: "t" }, fetchImpl);
    expect(deployment).toMatchObject({
      sha: "abc123",
      url: "preview-abc.vercel.app",
      aliases: ["preview.example"],
    });
    expect(deploymentMatchesUrl(deployment!, "https://preview.example")).toBe(true);
    expect(deploymentMatchesUrl(deployment!, "https://preview-abc.vercel.app")).toBe(true);
    expect(deploymentMatchesUrl(deployment!, "https://evil.example")).toBe(false);
    expect(await fetchDeployment("dpl_preview", {}, fetchImpl)).toBeNull();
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
