import { randomUUID } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runPreflight } from "../../scripts/deploy/preflight";
import { checkPreflightLegal } from "../../scripts/deploy/legal-preflight";
import { readMigrationPlan } from "../../scripts/migrations/plan";
import { checkLegalCompliance } from "../../scripts/check-legal-compliance";
import { isBlockingFailure } from "../../scripts/release-audit/types";
import { createDisposableDatabase } from "../helpers/disposable-database";
import { legalIdentityFixture, legalContentFixture } from "../helpers/legal-fixtures";
import { seedLegalDefaults } from "@/modules/compliance/seed";
import {
  saveLegalIdentity,
  saveLegalDraft,
  publishLegalDocument,
} from "@/modules/compliance/editor";
import { legalDocuments, legalSettings, users } from "@/infrastructure/db/schema";

const execute = promisify(execFile);
const root = process.cwd();
let fixture: Awaited<ReturnType<typeof createDisposableDatabase>>;
let env: Record<string, string | undefined>;
let directory: string;

beforeAll(async () => {
  fixture = await createDisposableDatabase();
  await fixture.migrateThrough(6); // Real 0000–0006 SQL and seven real journal hashes.
  env = {
    DATABASE_URL: "postgres://fixture@production.invalid/fixture",
    DATABASE_URL_UNPOOLED: fixture.url,
    NEXT_PUBLIC_APP_URL: "https://store.test",
    APP_URL: "https://store.test",
    CRON_SECRET: randomUUID(),
    S3_ACCESS_KEY_ID: randomUUID(),
    S3_SECRET_ACCESS_KEY: randomUUID(),
    S3_ENDPOINT: "https://storage.test",
    // ISS-211: production email needs a transport that delivers.
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: "re_fixture_key",
    // ISS-127: a verified sender, a contact destination, and a signing secret
    // for unsubscribe links. The env contract blocks production without them.
    EMAIL_FROM: "Store <orders@store.test>",
    CONTACT_EMAIL: "support@store.test",
    UNSUBSCRIBE_SECRET: "fixture-unsubscribe-secret-value",
    SMTP_HOST: "smtp.test",
  };
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "iss126-bootstrap-report-"));
});
afterAll(async () => {
  await fixture?.close();
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
});

describe("ISS-126 review: real 0006 bootstrap before backup/migration", () => {
  it("blocks the pending audit contract while recording the legal bootstrap deferral", async () => {
    const result = await runPreflight(root, { env });
    expect(result.checks.find((check) => check.name === "pending-contract")).toMatchObject({
      severity: "block",
      status: "fail",
    });
    expect(result.ok).toBe(false);
    // A dirty migration tree must still trigger the drift gate locally; a clean
    // committed tree must pass it. Neither state changes the contract block.
    const dirtyMigrationTree =
      execFileSync("git", ["status", "--porcelain", "--", "drizzle/"], { encoding: "utf8" }).trim()
        .length > 0;
    expect(result.checks.find((check) => check.name === "schema-drift")?.status).toBe(
      dirtyMigrationTree ? "fail" : "pass",
    );
    expect(
      result.checks
        .filter((check) => check.status === "fail" && check.name !== "schema-drift")
        .map((check) => check.name),
    ).toEqual(["env-contract", "pending-contract"]);
    expect(result.checks.find((check) => check.name === "env-contract")?.detail).toContain(
      "database-verified-tls",
    );
    // Pending is "everything after the fixture's 0006 head", derived rather than
    // hard-coded: every new migration would otherwise fail this unrelated test.
    const journalTags = (
      JSON.parse(fs.readFileSync(path.join(root, "drizzle/meta/_journal.json"), "utf8")) as {
        entries: { tag: string }[];
      }
    ).entries.map((entry) => entry.tag);
    expect(result.plan).toMatchObject({ applied: 7, pending: journalTags.slice(7) });
    expect(result.plan.pending).toContain("0007_legal_documents");
    expect(result.plan.pending).toContain("0008_legal_owner_consent");
    expect(result.checks.find((check) => check.name === "legal-bootstrap-readiness")).toMatchObject(
      { severity: "warn", status: "skip" },
    );
    expect(
      result.checks.find((check) => check.name === "legal-bootstrap-readiness")?.detail,
    ).toContain("AFTER backup");
    const [before] =
      await fixture.client`select to_regclass('legal_settings') as legal, (select count(*)::int from drizzle.__drizzle_migrations) as applied`;
    expect(before).toEqual({ legal: null, applied: 7 }); // preflight did not migrate or seed.
    expect(isBlockingFailure(await checkLegalCompliance(env))).toBe(true); // ordinary gate never defers.
  });

  it("defers a completely empty database as a verified fresh bootstrap, but not once any public table exists", async () => {
    const empty = await createDisposableDatabase();
    try {
      const freshEnv = { ...env, DATABASE_URL_UNPOOLED: empty.url };
      const freshPlan = readMigrationPlan(root, 0);

      const fresh = await checkPreflightLegal(root, freshEnv, freshPlan);
      expect(fresh).toMatchObject([
        { check: "legal-bootstrap-readiness", severity: "warn", status: "skip" },
      ]);
      expect(fresh[0]?.detail).toContain("Empty database");

      // A plan that claims any applied migration is not a fresh bootstrap.
      expect(
        isBlockingFailure(await checkPreflightLegal(root, freshEnv, { ...freshPlan, applied: 1 })),
      ).toBe(true);

      // One unrelated public table makes the absent journal ambiguous.
      await empty.client`create table public_fixture (id integer)`;
      try {
        expect(isBlockingFailure(await checkPreflightLegal(root, freshEnv, freshPlan))).toBe(true);
      } finally {
        await empty.client`drop table public_fixture`;
      }
    } finally {
      await empty.close();
    }
  });

  it("never defers an outage, partial legal schema, or mismatched applied journal", async () => {
    const plan = readMigrationPlan(root, 7);
    expect(
      isBlockingFailure(
        await checkPreflightLegal(
          root,
          { ...env, DATABASE_URL_UNPOOLED: "postgres://127.0.0.1:1/unavailable" },
          plan,
        ),
      ),
    ).toBe(true);
    await fixture.client`create table legal_settings (id integer)`;
    try {
      const partial = await checkPreflightLegal(root, env, plan);
      expect(isBlockingFailure(partial)).toBe(true);
      expect(partial.some((check) => check.status === "skip")).toBe(false);
    } finally {
      await fixture.client`drop table legal_settings`; // only this test-owned DB's incomplete table
    }
    const [row] =
      await fixture.client`select id, hash from drizzle.__drizzle_migrations order by id limit 1`;
    await fixture.client`update drizzle.__drizzle_migrations set hash = 'mismatched-test-prefix' where id = ${row!.id}`;
    try {
      expect(isBlockingFailure(await checkPreflightLegal(root, env, plan))).toBe(true);
    } finally {
      await fixture.client`update drizzle.__drizzle_migrations set hash = ${row!.hash} where id = ${row!.id}`;
    }
    expect(isBlockingFailure(await checkPreflightLegal(root, env, { ...plan, applied: 6 }))).toBe(
      true,
    );
    await fixture.client`alter table drizzle.__drizzle_migrations rename to hidden_fixture_journal`;
    try {
      expect(
        isBlockingFailure(await checkPreflightLegal(root, env, readMigrationPlan(root, 0))),
      ).toBe(true);
    } finally {
      await fixture.client`alter table drizzle.hidden_fixture_journal rename to __drizzle_migrations`;
    }
  });

  it("makes the mandatory post-migration gate decisive: missing settings BLOCK, seeded demo WARN, live drafts BLOCK, reviewed live PASS", async () => {
    await fixture.migrateThrough();
    const plan = readMigrationPlan(root, 9);
    expect(isBlockingFailure(await checkPreflightLegal(root, env, plan))).toBe(true);
    // Empty demo documents must not hide a missing history table from the reader.
    await fixture.connection.insert(legalSettings).values({ id: 1, complianceMode: "demo" });
    await fixture.client`alter table legal_document_versions rename to hidden_empty_history_fixture`;
    try {
      expect(isBlockingFailure(await checkPreflightLegal(root, env, plan))).toBe(true);
      expect(isBlockingFailure(await checkLegalCompliance(env))).toBe(true);
    } finally {
      await fixture.client`alter table hidden_empty_history_fixture rename to legal_document_versions`;
    }
    await seedLegalDefaults(fixture.connection);
    // A stale/ambiguous migration plan never gets clearance from existing demo tables.
    expect(
      isBlockingFailure(await checkPreflightLegal(root, env, readMigrationPlan(root, 7))),
    ).toBe(true);
    const report = path.join(directory, "new", "nested", "legal.md");
    const args = ["--import", "tsx", "scripts/check-legal-compliance.ts", "--report", report];
    const demo = await execute(process.execPath, args, { env: { ...process.env, ...env } });
    expect(demo.stdout).toContain("(warn)");
    expect(fs.readFileSync(report, "utf8")).toContain("## Legal compliance");
    await fixture.connection.update(legalSettings).set({ complianceMode: "live" });
    await expect(
      execute(process.execPath, args, { env: { ...process.env, ...env } }),
    ).rejects.toMatchObject({ code: 1 });
    expect(fs.readFileSync(report, "utf8")).toContain("| block | fail |");
    expect(isBlockingFailure(await checkPreflightLegal(root, env, plan))).toBe(true);

    const [owner] = await fixture.connection
      .insert(users)
      .values({ email: `bootstrap-${randomUUID()}@merchant.test`, role: "owner" })
      .returning();
    const actor = { id: owner!.id, email: owner!.email, role: "owner" as const };
    await saveLegalIdentity(
      actor,
      { expectedRevision: 1, identity: legalIdentityFixture },
      fixture.connection,
    );
    for (const document of await fixture.connection.select().from(legalDocuments)) {
      const draft = await saveLegalDraft(
        actor,
        {
          documentId: document.id,
          expectedVersion: document.version,
          content: legalContentFixture(),
        },
        fixture.connection,
      );
      await publishLegalDocument(
        actor,
        { documentId: document.id, expectedVersion: draft.version, reviewed: true },
        fixture.connection,
      );
    }
    expect(isBlockingFailure(await checkLegalCompliance(env))).toBe(false);
    // Even an otherwise ready, already-migrated store must BLOCK on schema damage.
    await fixture.client`alter table legal_document_versions rename to hidden_fixture_versions`;
    try {
      expect(isBlockingFailure(await checkPreflightLegal(root, env, plan))).toBe(true);
    } finally {
      await fixture.client`alter table hidden_fixture_versions rename to legal_document_versions`;
    }
    expect(
      (await execute(process.execPath, args, { env: { ...process.env, ...env } })).stdout,
    ).toContain("Legal compliance: passed");
  });
});
